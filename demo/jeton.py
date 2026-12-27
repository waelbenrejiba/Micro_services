"""Fabrique un jeton JWT HS256 de démonstration, sans aucune bibliothèque.

    python demo/jeton.py COMPTABLE
    python demo/jeton.py PATIENT 11111111-1111-1111-1111-111111111111

Le secret est lu dans JWT_SECRET (sinon : la clé de développement du compose).
Le jeton est valable une heure. Ne sert qu'aux essais : en vrai, les jetons
viennent de POST /auth/login (ms-medecin-service) ou /auth/token/ (ms-patient-service).
"""
import base64
import hashlib
import hmac
import json
import os
import sys
import time


def b64(donnees: bytes) -> str:
    return base64.urlsafe_b64encode(donnees).rstrip(b"=").decode()


def jeton(role: str, patient_id: str | None = None) -> str:
    secret = os.environ.get("JWT_SECRET", "cle-de-developpement-a-changer-32-caracteres")
    maintenant = int(time.time())
    contenu = {"sub": "demo-" + role.lower(), "role": role, "iat": maintenant, "exp": maintenant + 3600}
    if patient_id:
        contenu["patientId"] = patient_id
    entete = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    corps = b64(json.dumps(contenu).encode())
    signature = hmac.new(secret.encode(), f"{entete}.{corps}".encode(), hashlib.sha256).digest()
    return f"{entete}.{corps}.{b64(signature)}"


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    print(jeton(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
