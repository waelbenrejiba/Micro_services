from rest_framework.permissions import BasePermission

LECTURE = {"ADMIN", "RECEPTIONNISTE", "MEDECIN", "PATIENT", "SERVICE"}
ECRITURE = {"create": {"ADMIN", "RECEPTIONNISTE", "SERVICE"},
            "update": {"ADMIN", "RECEPTIONNISTE"},
            "partial_update": {"ADMIN", "RECEPTIONNISTE"},
            "destroy": {"ADMIN"}}


class PatientPermission(BasePermission):
    def has_permission(self, request, view):
        role = getattr(request.user, "role", None)
        if view.action == "count_patients":
            return role in {"ADMIN", "RECEPTIONNISTE", "MEDECIN"}
        return role in ECRITURE.get(view.action, LECTURE)
