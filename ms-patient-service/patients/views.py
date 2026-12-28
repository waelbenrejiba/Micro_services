from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework import status

from .comptes import creer_compte_pour_fiche, patient_du_compte, supprimer_fiche
from .models import Patient
from .serializers import PatientSerializer
from .permissions import PatientPermission


class PatientViewSet(viewsets.ModelViewSet):

    serializer_class = PatientSerializer
    permission_classes = [PatientPermission]

    queryset = Patient.objects.all()

    filterset_fields = ["nom", "prenom", "assurance"]

    search_fields = [
        "nom",
        "prenom",
        "telephone",
        "assurance",
    ]

    ordering_fields = [
        "nom",
        "prenom",
        "date_naissance",
        "created_at",
    ]

    ordering = ["nom", "prenom"]

    def create(self, request, *args, **kwargs):
        # Doublon refusé : même nom, prénom (sans tenir compte des majuscules) et date de
        # naissance qu'une fiche existante. Même règle qu'à l'inscription en ligne (comptes.py).
        fiche = self.get_serializer(data=request.data)
        fiche.is_valid(raise_exception=True)
        donnees = fiche.validated_data
        if Patient.objects.filter(nom__iexact=donnees["nom"], prenom__iexact=donnees["prenom"],
                                  date_naissance=donnees["date_naissance"]).exists():
            return Response(
                {"detail": "Une fiche existe déjà pour ce patient (même nom, prénom et date de naissance)."},
                status=status.HTTP_409_CONFLICT)
        self.perform_create(fiche)
        return Response(fiche.data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        # DELETE : la fiche est supprimée et son compte désactivé, dans la même transaction
        supprimer_fiche(instance)

    def get_queryset(self):
        queryset = super().get_queryset()

        # Un patient connecté ne voit que sa fiche (liste, recherche, count) ;
        # celle d'un autre est donc introuvable (404).
        patient = patient_du_compte(self.request.user)
        if patient is not None:
            queryset = queryset.filter(pk=patient.pk)

        nom = self.request.query_params.get("nom")

        if nom:
            queryset = queryset.filter(
                nom__icontains=nom.strip()
            )

        return queryset

    @action(
        detail=False,
        methods=["get"],
        url_path="count"
    )
    def count_patients(self, request):
        return Response({
            "total_patients": self.get_queryset().count()
        })

    @action(
        detail=True,
        methods=["post"],
        url_path="compte"
    )
    def creer_compte(self, request, pk=None):
        # Réception ou administrateur (écriture, voir PatientPermission)
        patient = self.get_object()
        return creer_compte_pour_fiche(patient.pk, request)
