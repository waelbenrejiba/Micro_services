import uuid

from django.conf import settings
from django.db import models
from django.core.validators import RegexValidator


phone_validator = RegexValidator(
    regex=r"^\+?[0-9\s\-()]{8,20}$",
    message="Numéro de téléphone invalide."
)


class Patient(models.Model):

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    nom = models.CharField(
        max_length=100,
        db_index=True
    )

    prenom = models.CharField(
        max_length=100
    )

    date_naissance = models.DateField()

    telephone = models.CharField(
        max_length=20,
        validators=[phone_validator]
    )

    assurance = models.CharField(
        max_length=150,
        blank=True,
        default=""
    )

    # Compte de connexion du patient. Facultatif : une fiche créée par la réception n'en a pas.
    compte = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="patient"
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    updated_at = models.DateTimeField(
        auto_now=True
    )

    class Meta:
        db_table = "patients"
        ordering = ["nom", "prenom"]
        indexes = [
            models.Index(fields=["nom", "prenom"]),
        ]

    def __str__(self):
        return f"{self.nom} {self.prenom}"