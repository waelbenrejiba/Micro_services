"""Réglages de ms-patient-service (Django) pour l'intégration.

Ajoutés par docker-compose.integration.yml à côté du code de Wael, sans le modifier.
"""
from config.settings import *  # noqa: F401,F403
from config.settings import REST_FRAMEWORK

REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "integration.auth.JetonPasserelle",
        *REST_FRAMEWORK["DEFAULT_AUTHENTICATION_CLASSES"],
    ],
}
