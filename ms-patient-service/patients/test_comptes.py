"""Comptes patient : inscription, jetons (role, patientId), cloisonnement entre patients."""
from datetime import date

from django.contrib.auth.models import Group, User
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from patients.models import Patient

MOT_DE_PASSE = "Fleur-de-Jasmin-2026"


class ComptesPatientTest(APITestCase):

    def setUp(self):
        # compte de la réception, comme le compte technique de ms-rendezvous-service
        self.reception = User.objects.create_user(username="reception", password="TestPassword123!")
        self.reception.groups.add(Group.objects.create(name="Receptionnistes"))

    # ----- outils -----

    def inscrire(self, email="alice@exemple.tn", nom="Ben Ali", prenom="Alice", **autres):
        donnees = {"email": email, "motDePasse": MOT_DE_PASSE, "nom": nom, "prenom": prenom,
                   "date_naissance": "1995-03-12", "telephone": "+216 22 333 444", "assurance": "CNAM"}
        donnees.update(autres)
        return self.client.post("/api/auth/register/patient/", donnees, format="json")

    def connecter(self, username, password=MOT_DE_PASSE):
        reponse = self.client.post("/api/auth/token/", {"username": username, "password": password}, format="json")
        self.assertEqual(reponse.status_code, status.HTTP_200_OK, reponse.data)
        return reponse.data

    def en_tant_que(self, jetons):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + jetons["access"])

    # ----- inscription -----

    def test_inscription_cree_le_compte_et_la_fiche(self):
        reponse = self.inscrire(email="Alice@Exemple.TN")
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)
        patient = Patient.objects.get(pk=reponse.data["id"])
        self.assertEqual(patient.compte.username, "alice@exemple.tn")
        self.assertEqual(patient.compte.email, "alice@exemple.tn")

    def test_email_deja_utilise_409_sans_tenir_compte_des_majuscules(self):
        self.inscrire()
        reponse = self.inscrire(email="ALICE@exemple.tn", nom="Autre", prenom="Personne")
        self.assertEqual(reponse.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(Patient.objects.count(), 1)

    def test_fiche_identique_409_et_jamais_rattachee(self):
        fiche = Patient.objects.create(nom="Ben Ali", prenom="Alice", date_naissance=date(1995, 3, 12),
                                       telephone="+216 22 333 444")
        reponse = self.inscrire(nom="BEN ALI", prenom="alice")
        self.assertEqual(reponse.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("réception", reponse.data["detail"])
        fiche.refresh_from_db()
        self.assertIsNone(fiche.compte)
        self.assertFalse(User.objects.filter(username="alice@exemple.tn").exists())

    def test_mot_de_passe_faible_400_et_rien_n_est_cree(self):
        reponse = self.inscrire(motDePasse="12345678")
        self.assertEqual(reponse.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("motDePasse", reponse.data)
        self.assertEqual(Patient.objects.count(), 0)
        self.assertEqual(User.objects.count(), 1)  # seulement la réception

    def test_champ_manquant_400(self):
        reponse = self.client.post("/api/auth/register/patient/", {"email": "x@exemple.tn"}, format="json")
        self.assertEqual(reponse.status_code, status.HTTP_400_BAD_REQUEST)

    # ----- jetons -----

    def test_jeton_patient_contient_role_et_patient_id_meme_apres_refresh(self):
        patient_id = self.inscrire().data["id"]
        jetons = self.connecter("ALICE@exemple.tn")  # email sans tenir compte des majuscules
        acces = AccessToken(jetons["access"])
        self.assertEqual(acces["role"], "PATIENT")
        self.assertEqual(acces["patientId"], patient_id)

        reponse = self.client.post("/api/auth/token/refresh/", {"refresh": jetons["refresh"]}, format="json")
        nouveau = AccessToken(reponse.data["access"])
        self.assertEqual(nouveau["role"], "PATIENT")
        self.assertEqual(nouveau["patientId"], patient_id)

    def test_jeton_reception(self):
        acces = AccessToken(self.connecter("reception", "TestPassword123!")["access"])
        self.assertEqual(acces["role"], "RECEPTIONNISTE")
        self.assertNotIn("patientId", acces.payload)

    # ----- patient A contre patient B -----

    def test_un_patient_ne_voit_que_sa_fiche_et_n_ecrit_rien(self):
        id_a = self.inscrire().data["id"]
        id_b = self.inscrire(email="bob@exemple.tn", nom="Trabelsi", prenom="Bob").data["id"]
        self.en_tant_que(self.connecter("alice@exemple.tn"))

        liste = self.client.get("/api/patients/")
        self.assertEqual(liste.data["count"], 1)
        self.assertEqual(liste.data["results"][0]["id"], id_a)
        self.assertEqual(self.client.get("/api/patients/?search=Trabelsi").data["count"], 0)
        self.assertEqual(self.client.get("/api/patients/?nom=Trabelsi").data["count"], 0)
        self.assertEqual(self.client.get("/api/patients/count/").data["total_patients"], 1)
        self.assertEqual(self.client.get(f"/api/patients/{id_a}/").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f"/api/patients/{id_b}/").status_code, status.HTTP_404_NOT_FOUND)

        # aucune écriture, même sur sa propre fiche
        self.assertEqual(self.client.patch(f"/api/patients/{id_a}/", {"nom": "X"}, format="json").status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.patch(f"/api/patients/{id_b}/", {"nom": "X"}, format="json").status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(f"/api/patients/{id_b}/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post("/api/patients/", {}, format="json").status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(f"/api/patients/{id_b}/compte/", {}, format="json").status_code,
                         status.HTTP_403_FORBIDDEN)
        self.assertEqual(Patient.objects.get(pk=id_b).nom, "Trabelsi")

    def test_la_reception_voit_toutes_les_fiches(self):
        self.inscrire()
        self.inscrire(email="bob@exemple.tn", nom="Trabelsi", prenom="Bob")
        self.en_tant_que(self.connecter("reception", "TestPassword123!"))
        self.assertEqual(self.client.get("/api/patients/").data["count"], 2)

    # ----- compte créé par la réception pour une fiche existante -----

    def test_la_reception_cree_le_compte_d_une_fiche_existante(self):
        fiche = Patient.objects.create(nom="Ben Ali", prenom="Alice", date_naissance=date(1995, 3, 12),
                                       telephone="+216 22 333 444")
        self.en_tant_que(self.connecter("reception", "TestPassword123!"))
        corps = {"email": "alice@exemple.tn", "motDePasse": MOT_DE_PASSE}

        reponse = self.client.post(f"/api/patients/{fiche.id}/compte/", corps, format="json")
        self.assertEqual(reponse.status_code, status.HTTP_201_CREATED, reponse.data)
        self.assertEqual(self.client.post(f"/api/patients/{fiche.id}/compte/",
                                          {"email": "autre@exemple.tn", "motDePasse": MOT_DE_PASSE},
                                          format="json").status_code, status.HTTP_409_CONFLICT)

        autre = Patient.objects.create(nom="Trabelsi", prenom="Bob", date_naissance=date(1990, 1, 1),
                                       telephone="+216 22 333 445")
        self.assertEqual(self.client.post(f"/api/patients/{autre.id}/compte/", corps, format="json").status_code,
                         status.HTTP_409_CONFLICT)  # email déjà pris

        self.client.credentials()
        acces = AccessToken(self.connecter("alice@exemple.tn")["access"])
        self.assertEqual(acces["patientId"], str(fiche.id))
