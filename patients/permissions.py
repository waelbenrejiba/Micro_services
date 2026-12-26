from rest_framework.permissions import BasePermission, SAFE_METHODS


class PatientPermission(BasePermission):

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        # Lecture accessible aux utilisateurs authentifiés.
        if request.method in SAFE_METHODS:
            return True

        # Écriture réservée aux administrateurs et réceptionnistes.
        return (
            user.is_staff
            or user.groups.filter(
                name__in=["Administrateurs", "Receptionnistes"]
            ).exists()
        )