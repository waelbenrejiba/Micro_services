from datetime import date

from rest_framework import serializers

from .models import Patient


class PatientSerializer(serializers.ModelSerializer):

    # Vrai si la fiche a un compte de connexion (le compte lui-même n'est pas exposé)
    a_compte = serializers.SerializerMethodField()

    class Meta:
        model = Patient
        fields = [
            "id",
            "nom",
            "prenom",
            "date_naissance",
            "telephone",
            "assurance",
            "a_compte",
            "created_at",
            "updated_at",
        ]

        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
        ]

    def validate_nom(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Le nom est obligatoire."
            )

        return value

    def validate_prenom(self, value):
        value = value.strip()

        if not value:
            raise serializers.ValidationError(
                "Le prénom est obligatoire."
            )

        return value

    def validate_date_naissance(self, value):
        if value > date.today():
            raise serializers.ValidationError(
                "La date de naissance ne peut pas être dans le futur."
            )

        return value

    def get_a_compte(self, patient):
        return patient.compte_id is not None

    def validate_telephone(self, value):
        return value.strip()