from django.contrib import admin
from .models import Patient


@admin.register(Patient)
class PatientAdmin(admin.ModelAdmin):

    list_display = (
        "id",
        "nom",
        "prenom",
        "date_naissance",
        "telephone",
        "assurance",
    )

    search_fields = (
        "nom",
        "prenom",
        "telephone",
    )

    list_filter = ("assurance",)

    readonly_fields = (
        "id",
        "created_at",
        "updated_at",
    )