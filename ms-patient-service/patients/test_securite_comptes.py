"""Faille corrigée : un compte sans fiche ni rôle du personnel n'a accès à rien.

Avant la correction, le compte d'une fiche supprimée recevait le rôle RECEPTIONNISTE
et lisait toutes les fiches.
"""
import importlib
from datetime import date
from unittest import mock

from django.apps import apps
from django.contrib.auth.models import Group, User
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from patients.models import Patient

MOT_DE_PASSE = "Fleur-de-Jasmin-2026"
MOT_DE_PASSE_RECEPTION = "TestPassword123!"


class SecuriteComptesTest(APITestCase):

    def setUp(self):
        self.reception = User.objects.create_user(username="reception", password=MOT_DE_PASSE_RECEPTION)
        self.reception.groups.add(Group.objects.create(name="Receptionnistes"))
        # une autre fiche, qu'un compte orphelin ne doit jamais voir
        Patient.objects.create(nom="Trabelsi", prenom="Bob", date_naissance=date(1990, 1, 1))

    # ----- outils -----

    def inscrire_alice(self):
        donnees = {"email": "alice@exemple.tn", "motDePasse": MOT_DE_PASSE, "nom": "Ben Ali", "prenom": "Alice",
                   "date_naissance": "1995-03-12", "telephone": "+216 22 333 444", "assurance": "CNAM"}
        reponse = self.client.post("/api/auth/register/patient/", donnees, format="json")
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)
        return reponse.data["id"]

    def demander_jeton(self, username, password):
        return self.client.post("/api/auth/token/", {"username": username, "password": password}, format="json")

    def en_tant_que(self, acces):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + str(acces))

    def supprimer_par_l_api(self, patient_id):
        self.en_tant_que(AccessToken(self.demander_jeton("reception", MOT_DE_PASSE_RECEPTION).data["access"]))
        reponse = self.client.delete(f"/api/patients/{patient_id}/")
        self.client.credentials()
        return reponse

    # ----- fiche supprimée -----

    def test_fiche_supprimee_le_compte_n_obtient_plus_de_jeton(self):
        patient_id = self.inscrire_alice()
        self.assertEqual(self.supprimer_par_l_api(patient_id).status_code, status.HTTP_204_NO_CONTENT)

        self.assertFalse(User.objects.get(username="alice@exemple.tn").is_active)
        self.assertEqual(self.demander_jeton("alice@exemple.tn", MOT_DE_PASSE).status_code,
                         status.HTTP_401_UNAUTHORIZED)

    def test_fiche_supprimee_les_jetons_deja_emis_ne_donnent_plus_rien(self):
        patient_id = self.inscrire_alice()
        jetons = self.demander_jeton("alice@exemple.tn", MOT_DE_PASSE).data
        self.supprimer_par_l_api(patient_id)

        # le jeton refresh ne donne plus de jeton d'accès
        reponse = self.client.post("/api/auth/token/refresh/", {"refresh": jetons["refresh"]}, format="json")
        self.assertEqual(reponse.status_code, status.HTTP_401_UNAUTHORIZED)
        # le jeton d'accès n'ouvre plus rien dans ce service (compte désactivé)
        self.en_tant_que(jetons["access"])
        self.assertEqual(self.client.get("/api/patients/").status_code, status.HTTP_401_UNAUTHORIZED)

    def test_suppression_et_desactivation_dans_la_meme_transaction(self):
        from patients.comptes import supprimer_fiche
        patient_id = self.inscrire_alice()
        fiche = Patient.objects.get(pk=patient_id)
        # la suppression de la fiche échoue après la désactivation du compte : tout est annulé
        with mock.patch.object(Patient, "delete", side_effect=RuntimeError("panne simulée")):
            with self.assertRaises(RuntimeError):
                supprimer_fiche(fiche)
        self.assertTrue(User.objects.get(username="alice@exemple.tn").is_active)
        self.assertTrue(Patient.objects.filter(pk=patient_id).exists())

    # ----- compte ni patient ni personnel -----

    def test_compte_sans_fiche_ni_role_n_obtient_aucun_jeton(self):
        User.objects.create_user(username="inconnu", password=MOT_DE_PASSE)
        self.assertEqual(self.demander_jeton("inconnu", MOT_DE_PASSE).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_compte_sans_fiche_ni_role_refuse_meme_avec_un_jeton_deja_emis(self):
        inconnu = User.objects.create_user(username="inconnu", password=MOT_DE_PASSE)
        acces = RefreshToken.for_user(inconnu).access_token
        acces["role"] = "RECEPTIONNISTE"  # comme un jeton émis avant la correction
        self.en_tant_que(acces)

        self.assertEqual(self.client.get("/api/patients/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get("/api/patients/count/").status_code, status.HTTP_403_FORBIDDEN)
        # et son jeton refresh ne donne plus rien
        reponse = self.client.post("/api/auth/token/refresh/", {"refresh": str(RefreshToken.for_user(inconnu))},
                                   format="json")
        self.assertEqual(reponse.status_code, status.HTTP_401_UNAUTHORIZED)

    # ----- le personnel garde son accès -----

    def test_le_personnel_garde_le_role_receptionniste(self):
        admin = User.objects.create_user(username="admin", password=MOT_DE_PASSE)
        admin.groups.add(Group.objects.create(name="Administrateurs"))
        User.objects.create_user(username="staff", password=MOT_DE_PASSE, is_staff=True)

        for username, password in [("reception", MOT_DE_PASSE_RECEPTION), ("admin", MOT_DE_PASSE),
                                   ("staff", MOT_DE_PASSE)]:
            reponse = self.demander_jeton(username, password)
            self.assertEqual(reponse.status_code, status.HTTP_200_OK, username)
            self.assertEqual(AccessToken(reponse.data["access"])["role"], "RECEPTIONNISTE", username)
            self.en_tant_que(reponse.data["access"])
            self.assertEqual(self.client.get("/api/patients/").status_code, status.HTTP_200_OK, username)
            self.client.credentials()

    # ----- migration 0003 -----

    def test_migration_desactive_seulement_les_comptes_orphelins(self):
        migration = importlib.import_module("patients.migrations.0003_desactiver_comptes_orphelins")
        orphelin = User.objects.create_user(username="orphelin@exemple.tn", password=MOT_DE_PASSE)
        technique = User.objects.create_superuser(username="technique", password=MOT_DE_PASSE)
        staff = User.objects.create_user(username="staff", password=MOT_DE_PASSE, is_staff=True)
        patient = User.objects.create_user(username="patient@exemple.tn", password=MOT_DE_PASSE)
        Patient.objects.create(nom="Ben Ali", prenom="Alice", date_naissance=date(1995, 3, 12), compte=patient)

        migration.desactiver_comptes_orphelins(apps, None)

        for compte, actif in [(orphelin, False), (technique, True), (staff, True), (self.reception, True),
                              (patient, True)]:
            compte.refresh_from_db()
            self.assertEqual(compte.is_active, actif, compte.username)
