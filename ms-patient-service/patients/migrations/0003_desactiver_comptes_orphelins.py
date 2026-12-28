"""Désactive les comptes orphelins : ni patient (aucune fiche liée) ni personnel.

Avant la correction, supprimer une fiche laissait son compte actif, et ce compte recevait
le rôle RECEPTIONNISTE. Ne touche pas au personnel (is_staff, superutilisateur, groupes
Administrateurs / Receptionnistes), donc ni à la réception ni au compte technique de
ms-rendezvous-service.
"""
from django.db import migrations

GROUPES_PERSONNEL = ["Administrateurs", "Receptionnistes"]


def desactiver_comptes_orphelins(apps, schema_editor):
    User = apps.get_model("auth", "User")
    orphelins = (User.objects
                 .filter(is_active=True, is_staff=False, is_superuser=False, patient__isnull=True)
                 .exclude(groups__name__in=GROUPES_PERSONNEL))
    orphelins.update(is_active=False)


class Migration(migrations.Migration):

    dependencies = [
        ("patients", "0002_compte_patient"),
        ("auth", "0012_alter_user_first_name_max_length"),
    ]

    operations = [
        # retour en arrière : rien à refaire (on ne sait plus quels comptes étaient actifs)
        migrations.RunPython(desactiver_comptes_orphelins, migrations.RunPython.noop),
    ]
