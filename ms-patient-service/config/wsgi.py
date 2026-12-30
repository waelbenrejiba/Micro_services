"""
WSGI config for config project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/wsgi/
"""

import io
import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

application = get_wsgi_application()

if os.getenv("EUREKA_URL"):
    import py_eureka_client.eureka_client as eureka
    eureka.init(eureka_server=os.environ["EUREKA_URL"], app_name="ms-patient-service", instance_port=8000)


# ms-medecin-service (Spring 6.1) envoie le corps "en morceaux" (chunked), sans Content-Length.
# Django le croit alors vide et répond 400 : on lit le corps et on indique sa taille.
application_django = application


def application(environ, start_response):
    if environ.get("HTTP_TRANSFER_ENCODING", "").lower() == "chunked":
        corps = environ["wsgi.input"].read()
        environ["wsgi.input"] = io.BytesIO(corps)
        environ["CONTENT_LENGTH"] = str(len(corps))
    return application_django(environ, start_response)
