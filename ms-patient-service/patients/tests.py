import time
import uuid

import jwt
from django.conf import settings
from rest_framework.test import APITestCase

from patients.models import Patient

DATA = {"nom": "Test", "prenom": "Patient", "date_naissance": "1990-01-01", "telephone": "+21600000000"}


class PatientAPITest(APITestCase):
    def role(self, role, **claims):
        token = jwt.encode({"role": role, "exp": time.time() + 60, **claims}, settings.JWT_SECRET, "HS256")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_sans_jeton(self):
        self.assertEqual(self.client.get("/api/patients/").status_code, 401)

    def test_droits_ecriture(self):
        self.role("MEDECIN")
        self.assertEqual(self.client.post("/api/patients/", DATA).status_code, 403)
        self.role("RECEPTIONNISTE")
        self.assertEqual(self.client.post("/api/patients/", DATA).status_code, 201)

    def test_patient_isole(self):
        moi = Patient.objects.create(**DATA)
        autre = Patient.objects.create(**DATA)
        self.role("PATIENT", patientId=str(moi.id))
        self.assertEqual(self.client.get("/api/patients/").data["count"], 1)
        self.assertEqual(self.client.get(f"/api/patients/{autre.id}/").status_code, 404)
        self.role("PATIENT", patientId=str(uuid.uuid4()))
        self.assertEqual(self.client.get("/api/patients/").data["count"], 0)

    def test_date_future(self):
        self.role("ADMIN")
        r = self.client.post("/api/patients/", {**DATA, "date_naissance": "2099-01-01"})
        self.assertEqual(r.status_code, 400)
