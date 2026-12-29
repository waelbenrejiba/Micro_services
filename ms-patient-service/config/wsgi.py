"""
WSGI config for config project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/wsgi/
"""

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

application = get_wsgi_application()

if os.getenv("EUREKA_URL"):
    import py_eureka_client.eureka_client as eureka
    eureka.init(eureka_server=os.environ["EUREKA_URL"], app_name="ms-patient-service", instance_port=8000)
