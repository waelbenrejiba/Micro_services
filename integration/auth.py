"""Accepte dans ms-patient-service les jetons JWT émis par ms-medecin-service.

SimpleJWT n'accepte que ses propres jetons (token_type, user_id, compte dans la
base Django). Ici, la signature est vérifiée avec la clé partagée JWT_SECRET et
le rôle est lu dans le jeton.
"""
import os

import jwt
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

# rôle du jeton -> groupe Django attendu par PatientPermission
GROUPES = {"ADMIN": "Administrateurs", "RECEPTIONNISTE": "Receptionnistes"}


class Groupes:
    def __init__(self, nom):
        self.nom = nom

    def filter(self, name__in):
        return Groupes(self.nom if self.nom in name__in else None)

    def exists(self):
        return self.nom is not None


class UtilisateurDistant:
    """Utilisateur connu par son jeton, sans compte dans la base patient."""

    is_authenticated = True
    is_active = True
    is_staff = False

    def __init__(self, infos):
        self.username = infos.get("sub", "")
        self.groups = Groupes(GROUPES.get(infos.get("role")))


class JetonPasserelle(BaseAuthentication):
    def authenticate(self, request):
        entete = get_authorization_header(request).split()
        if len(entete) != 2 or entete[0].lower() != b"bearer":
            return None
        try:
            infos = jwt.decode(entete[1], os.environ["JWT_SECRET"], algorithms=["HS256"],
                               options={"require": ["exp"]})
        except jwt.PyJWTError:
            raise AuthenticationFailed("Jeton invalide ou expiré")
        if "token_type" in infos:
            return None  # jeton émis par Django : SimpleJWT s'en charge
        return UtilisateurDistant(infos), infos

    def authenticate_header(self, request):
        return "Bearer"
