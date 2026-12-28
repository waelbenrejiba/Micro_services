from datetime import date

from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from rest_framework import status

from patients.models import Patient


class PatientAPITest(APITestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="reception",
            password="TestPassword123!"
        )

        self.user.groups.create(name="Receptionnistes")
        self.client.force_authenticate(user=self.user)

        self.patient_data = {
            "nom": "Ben Rejiba",
            "prenom": "Wael",
            "date_naissance": "2003-05-15",
            "telephone": "+21620123456",
            "assurance": "CNAM",
        }

    def test_create_patient(self):
        response = self.client.post(
            "/api/patients/",
            self.patient_data,
            format="json"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED
        )

        self.assertEqual(Patient.objects.count(), 1)

    def test_list_patients(self):
        Patient.objects.create(**self.patient_data)

        response = self.client.get("/api/patients/")

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK
        )

        self.assertEqual(response.data["count"], 1)

    def test_patient_not_found(self):
        import uuid

        response = self.client.get(
            f"/api/patients/{uuid.uuid4()}/"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND
        )

    def test_reject_future_birth_date(self):
        data = self.patient_data.copy()
        data["date_naissance"] = "2099-01-01"

        response = self.client.post(
            "/api/patients/",
            data,
            format="json"
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST
        )

    def test_doublon_refuse_409(self):
        # Même nom, prénom (majuscules différentes) et date de naissance : doublon refusé
        Patient.objects.create(nom="Ben Rejiba", prenom="Wael", date_naissance=date(2003, 5, 15))
        data = self.patient_data.copy()
        data["nom"] = "BEN REJIBA"
        data["prenom"] = "wael"

        response = self.client.post("/api/patients/", data, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(Patient.objects.count(), 1)

    def test_homonyme_autre_date_de_naissance_accepte(self):
        # Même nom et prénom mais autre date de naissance : ce n'est pas un doublon
        Patient.objects.create(nom="Ben Rejiba", prenom="Wael", date_naissance=date(2001, 1, 1))

        response = self.client.post("/api/patients/", self.patient_data, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
