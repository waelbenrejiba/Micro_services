from rest_framework.permissions import BasePermission, SAFE_METHODS

from .comptes import est_personnel, patient_du_compte


class PatientPermission(BasePermission):

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        # Ni patient ni personnel (par exemple le compte d'une fiche supprimée) : aucun
        # accès, même en lecture et même avec un jeton émis avant la suppression.
        if patient_du_compte(user) is None and not est_personnel(user):
            return False

        # Lecture accessible aux patients (leur fiche seulement, voir views.py) et au personnel.
        if request.method in SAFE_METHODS:
            return True

        # Écriture réservée aux administrateurs et réceptionnistes.
        return est_personnel(user)