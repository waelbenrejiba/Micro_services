"""Comptes de connexion des patients et contenu des jetons JWT."""
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as ErreurDjango
from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import serializers, status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import Patient
from .serializers import PatientSerializer

EMAIL_DEJA_UTILISE = "Un compte existe déjà avec cet email."


# Groupes du personnel (réception, administration), en plus des comptes is_staff
GROUPES_PERSONNEL = ["Administrateurs", "Receptionnistes"]


def patient_du_compte(user):
    """Fiche du patient connecté, ou None (réception, administrateur, compte technique)."""
    return getattr(user, "patient", None)


def est_personnel(user):
    """Réception ou administration : compte is_staff, ou groupe Administrateurs / Receptionnistes."""
    return user.is_staff or user.groups.filter(name__in=GROUPES_PERSONNEL).exists()


def regle_connexion(user):
    """USER_AUTHENTICATION_RULE de simplejwt, appliquée à la connexion ET à /api/auth/token/refresh/.

    Seuls un patient (compte lié à une fiche) et le personnel obtiennent un jeton. Un compte
    désactivé, ou sans fiche ni rôle du personnel (fiche supprimée), n'obtient rien : 401.
    """
    return (user is not None and user.is_active
            and (patient_du_compte(user) is not None or est_personnel(user)))


def supprimer_fiche(patient):
    """Supprime la fiche et désactive son compte, dans une seule transaction (tout ou rien)."""
    with transaction.atomic():
        compte = patient.compte
        if compte is not None:
            compte.is_active = False
            compte.save(update_fields=["is_active"])
        patient.delete()


class JetonSerializer(TokenObtainPairSerializer):
    """POST /api/auth/token/ : ajoute au jeton le claim role et, pour un patient, patientId.

    Ces claims sont placés dans le jeton de rafraîchissement : simplejwt les recopie dans
    chaque nouveau jeton d'accès obtenu par /api/auth/token/refresh/.
    """

    @classmethod
    def get_token(cls, user):
        jeton = super().get_token(user)
        patient = patient_du_compte(user)
        if patient is not None:
            jeton["role"] = "PATIENT"
            jeton["patientId"] = str(patient.id)
        elif est_personnel(user):
            jeton["role"] = "RECEPTIONNISTE"
        else:  # déjà refusé par regle_connexion ; par sécurité, jamais de rôle par défaut
            raise AuthenticationFailed("Ce compte n'a accès à aucune donnée.")
        return jeton

    def validate(self, attrs):
        # un identifiant email est comparé sans tenir compte des majuscules
        if "@" in attrs.get(self.username_field, ""):
            attrs[self.username_field] = attrs[self.username_field].strip().lower()
        return super().validate(attrs)


class CompteSerializer(serializers.Serializer):
    email = serializers.EmailField()
    motDePasse = serializers.CharField(write_only=True)


def email_deja_utilise(email):
    return User.objects.filter(Q(username__iexact=email) | Q(email__iexact=email)).exists()


def verifier_mot_de_passe(mot_de_passe, email):
    """Validateurs de mot de passe de Django (longueur, mot de passe courant, trop proche de l'email...)."""
    try:
        validate_password(mot_de_passe, user=User(username=email, email=email))
    except ErreurDjango as e:
        raise serializers.ValidationError({"motDePasse": list(e.messages)})


def creer_utilisateur(email, mot_de_passe):
    return User.objects.create_user(username=email, email=email, password=mot_de_passe)


class InscriptionPatientView(APIView):
    """POST /api/auth/register/patient/ (public) : crée le compte et la fiche du patient."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        compte = CompteSerializer(data=request.data)
        compte.is_valid(raise_exception=True)
        fiche = PatientSerializer(data=request.data)
        fiche.is_valid(raise_exception=True)

        email = compte.validated_data["email"].strip().lower()
        mot_de_passe = compte.validated_data["motDePasse"]
        if email_deja_utilise(email):
            return Response({"detail": EMAIL_DEJA_UTILISE}, status=status.HTTP_409_CONFLICT)

        # Une fiche à ce nom existe déjà : on ne la rattache JAMAIS automatiquement,
        # sinon n'importe qui pourrait se faire passer pour ce patient.
        donnees = fiche.validated_data
        if Patient.objects.filter(nom__iexact=donnees["nom"], prenom__iexact=donnees["prenom"],
                                  date_naissance=donnees["date_naissance"]).exists():
            return Response(
                {"detail": "Une fiche existe déjà à ce nom : adressez-vous à la réception pour créer votre compte."},
                status=status.HTTP_409_CONFLICT)

        verifier_mot_de_passe(mot_de_passe, email)
        try:
            with transaction.atomic():  # compte et fiche, ou rien
                utilisateur = creer_utilisateur(email, mot_de_passe)
                patient = fiche.save(compte=utilisateur)
        except IntegrityError:  # même email inscrit au même instant
            return Response({"detail": EMAIL_DEJA_UTILISE}, status=status.HTTP_409_CONFLICT)

        return Response({"id": str(patient.id), "email": email}, status=status.HTTP_201_CREATED)


def creer_compte_pour_fiche(patient_id, request):
    """POST /api/patients/{id}/compte/ (réception) : crée le compte d'une fiche existante."""
    compte = CompteSerializer(data=request.data)
    compte.is_valid(raise_exception=True)
    email = compte.validated_data["email"].strip().lower()
    mot_de_passe = compte.validated_data["motDePasse"]
    if email_deja_utilise(email):
        return Response({"detail": EMAIL_DEJA_UTILISE}, status=status.HTTP_409_CONFLICT)
    verifier_mot_de_passe(mot_de_passe, email)

    try:
        with transaction.atomic():
            patient = Patient.objects.select_for_update().get(pk=patient_id)  # verrou : deux créations simultanées
            if patient.compte_id is not None:
                return Response({"detail": "Cette fiche a déjà un compte."}, status=status.HTTP_409_CONFLICT)
            patient.compte = creer_utilisateur(email, mot_de_passe)
            patient.save(update_fields=["compte", "updated_at"])
    except IntegrityError:
        return Response({"detail": EMAIL_DEJA_UTILISE}, status=status.HTTP_409_CONFLICT)

    return Response({"id": str(patient.id), "email": email}, status=status.HTTP_201_CREATED)
