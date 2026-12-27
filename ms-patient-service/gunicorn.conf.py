"""Lu automatiquement par gunicorn au démarrage (fichier ./gunicorn.conf.py).

Les options de la ligne de commande (--workers, --bind...) restent prioritaires.
Ici seulement l'inscription dans Eureka, si EUREKA_URL est définie.
"""
import os
import subprocess
import sys

inscription = None


def when_ready(server):
    """Appelé une fois, dans le processus maître, avant la création des workers."""
    global inscription
    if os.getenv("EUREKA_URL"):
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "eureka_inscription.py")
        inscription = subprocess.Popen([sys.executable, script])


def on_exit(server):
    """Arrêt de gunicorn : le processus d'inscription se désinscrit d'Eureka."""
    if inscription is not None:
        inscription.terminate()
        inscription.wait(timeout=10)
