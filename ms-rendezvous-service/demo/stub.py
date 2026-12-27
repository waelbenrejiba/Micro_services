"""Faux ms-patient-service et ms-medecin-service, pour tester ms-rendezvous-service seul.

Patients 11111111-1111-1111-1111-111111111111 et 22222222-2222-2222-2222-222222222222,
médecins 1 et 2. Chaque médecin est libre les 7 prochains jours
à 09:00, 09:30, 10:00 et 14:00.
"""
import json
import re
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CRENEAUX = ["09:00-09:30", "09:30-10:00", "10:00-10:30", "14:00-14:30"]
PATIENTS = {
    "11111111-1111-1111-1111-111111111111": ("Trabelsi", "Sami"),
    "22222222-2222-2222-2222-222222222222": ("Mansour", "Leila"),
}
MEDECINS = {1, 2}


def reponse(chemin):
    if m := re.fullmatch(r"/api/patients/([0-9a-f-]+)/", chemin):
        if (i := m[1]) in PATIENTS:
            nom, prenom = PATIENTS[i]
            return 200, {"id": i, "nom": nom, "prenom": prenom}
    if m := re.fullmatch(r"/medecins/(\d+)/disponibilites", chemin):
        if int(m[1]) in MEDECINS:
            jours = [date.today() + timedelta(days=n) for n in range(1, 8)]
            return 200, [{"jour": j.isoformat(), "creneau": c} for j in jours for c in CRENEAUX]
    return 404, {"detail": "introuvable"}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        code, corps = reponse(self.path)
        donnees = json.dumps(corps).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(donnees)))
        self.end_headers()
        self.wfile.write(donnees)


if __name__ == "__main__":
    ThreadingHTTPServer(("", 8080), Handler).serve_forever()
