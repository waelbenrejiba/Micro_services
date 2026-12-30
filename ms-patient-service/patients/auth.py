import jwt
from django.conf import settings
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed


class Utilisateur:
    is_authenticated = True

    def __init__(self, claims):
        self.role = claims.get("role")
        self.patient_id = claims.get("patientId")


class JetonAuthentication(BaseAuthentication):
    def authenticate(self, request):
        parts = get_authorization_header(request).split()
        if len(parts) != 2 or parts[0].lower() != b"bearer":
            return None
        try:
            claims = jwt.decode(parts[1], settings.JWT_SECRET, algorithms=["HS256"],
                                options={"require": ["exp", "role"]})
        except jwt.PyJWTError:
            raise AuthenticationFailed("Jeton invalide ou expiré")
        return Utilisateur(claims), None

    def authenticate_header(self, request):
        return "Bearer"
