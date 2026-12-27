"""Inscrit ms-patient-service dans Eureka, puis envoie un battement toutes les 30 s.

Lancé une seule fois par le processus maître de gunicorn (voir gunicorn.conf.py),
dans un processus à part : les 3 workers ne s'inscrivent pas, le service
n'apparaît donc qu'une fois dans Eureka.

On inscrit le NOM D'HÔTE (ms-patient-service) et non l'adresse IP : la passerelle
appelle ce nom, et Django refuse (400) un hôte absent de ALLOWED_HOSTS.

Arrêt par SIGTERM : désinscription d'Eureka avant de quitter.
"""
import logging
import os
import signal
import threading

import py_eureka_client.eureka_client as eureka_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [eureka] %(message)s")
log = logging.getLogger("eureka")
logging.getLogger("httpx").setLevel(logging.WARNING)  # pas une ligne par battement, les erreurs restent visibles

NOM = "ms-patient-service"
HOTE = os.getenv("EUREKA_INSTANCE_HOST", NOM)
PORT = int(os.getenv("PORT", "8000"))

arret = threading.Event()
signal.signal(signal.SIGTERM, lambda *_: arret.set())

# Eureka peut démarrer après nous : on réessaie toutes les 5 s
while not arret.is_set():
    try:
        eureka_client.init(
            eureka_server=os.environ["EUREKA_URL"],
            app_name=NOM,
            instance_id=f"{HOTE}:{PORT}",
            instance_host=HOTE,
            instance_port=PORT,
            should_discover=False,  # ce service n'appelle personne via Eureka
            status_page_url=f"http://{HOTE}:{PORT}/api/docs/",
            health_check_url=f"http://{HOTE}:{PORT}/metrics",
        )
        log.info("Inscrit dans Eureka : %s:%s", HOTE, PORT)
        break
    except Exception as erreur:  # serveur Eureka pas encore prêt
        log.warning("Eureka injoignable (%s), nouvel essai dans 5 s", erreur)
        arret.wait(5)

arret.wait()
eureka_client.stop()
log.info("Désinscrit d'Eureka")
