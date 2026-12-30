import uuid

from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework import status

from .models import Patient
from .serializers import PatientSerializer
from .permissions import PatientPermission


class PatientViewSet(viewsets.ModelViewSet):

    serializer_class = PatientSerializer
    permission_classes = [PatientPermission]

    queryset = Patient.objects.all()

    filterset_fields = ["nom", "prenom", "assurance"]

    search_fields = [
        "nom",
        "prenom",
        "telephone",
        "assurance",
    ]

    ordering_fields = [
        "nom",
        "prenom",
        "date_naissance",
        "created_at",
    ]

    ordering = ["nom", "prenom"]

    def get_queryset(self):
        queryset = super().get_queryset()

        user = self.request.user
        if user.role == "PATIENT":  # un patient ne voit que son dossier
            try:
                queryset = queryset.filter(pk=uuid.UUID(str(user.patient_id)))
            except ValueError:
                return queryset.none()

        nom = self.request.query_params.get("nom")

        if nom:
            queryset = queryset.filter(
                nom__icontains=nom.strip()
            )

        return queryset

    @action(
        detail=False,
        methods=["get"],
        url_path="count"
    )
    def count_patients(self, request):
        return Response({
            "total_patients": self.get_queryset().count()
        })