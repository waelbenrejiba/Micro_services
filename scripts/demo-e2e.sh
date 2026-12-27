#!/usr/bin/env bash
# Parcours complet de la démo, uniquement à travers la passerelle (http://localhost:8080).
# Relançable : chaque passage crée un nouveau médecin et un nouveau patient.
#
#   docker compose up --build -d     # depuis la racine du projet
#   scripts/demo-e2e.sh
#
# Besoin de : bash, curl, python 3 (seulement pour lire le JSON), docker compose (test de panne).
set -euo pipefail
cd "$(dirname "$0")/.."

GW=${GW:-http://localhost:8080}
COMPTABLE_EMAIL=${COMPTABLE_EMAIL:-comptable@hopital.tn}
COMPTABLE_PASSWORD=${COMPTABLE_PASSWORD:-comptable-demo-2026}

PY=""
for p in python3 python; do
  if "$p" -c "" >/dev/null 2>&1; then PY=$p; break; fi
done
[ -n "$PY" ] || { echo "python 3 introuvable"; exit 1; }

# appel MÉTHODE URL [JETON] [CORPS] : remplit CODE et CORPS.
# Réessaie tant que la passerelle répond 502/503/504 (service pas encore inscrit dans Eureka).
appel() {
  local methode=$1 url=$2 jeton=${3:-} corps=${4:-} essai sortie
  local args=(-s -X "$methode" -w '\n%{http_code}' -H 'Content-Type: application/json')
  if [ -n "$jeton" ]; then args+=(-H "Authorization: Bearer $jeton"); fi
  if [ -n "$corps" ]; then args+=(-d "$corps"); fi
  for essai in $(seq 1 60); do
    sortie=$(curl "${args[@]}" "$GW$url") || sortie=$'\n000'
    CODE=${sortie##*$'\n'}   # dernière ligne : le code HTTP
    CORPS=${sortie%$'\n'*}   # le reste : le corps de la réponse
    case $CODE in 000|502|503|504) sleep 3 ;; *) break ;; esac
  done
}

# attendu CODE "description" : arrête le script si le code HTTP n'est pas le bon
attendu() {
  if [ "$CODE" != "$1" ]; then
    echo "ÉCHEC : $2 -> HTTP $CODE (attendu $1) : $CORPS"
    exit 1
  fi
  echo "  ok   $2 ($CODE)"
}

# lire 'd["champ"]' : extrait une valeur du dernier corps JSON reçu
lire() {
  printf '%s' "$CORPS" | "$PY" -c "import json,sys; d=json.load(sys.stdin, parse_float=str); print($1)"
}

# attendre_factures PATIENT NOMBRE : la facture est créée de façon asynchrone (Kafka)
attendre_factures() {
  local essai
  for essai in $(seq 1 90); do
    appel GET "/factures/patient/$1" "$COMPTABLE"
    if [ "$CODE" = 200 ] && [ "$(lire 'len(d)')" -ge "$2" ]; then return 0; fi
    sleep 2
  done
  echo "ÉCHEC : $2 facture(s) attendue(s) pour le patient $1, reçu : HTTP $CODE $CORPS"
  exit 1
}

SUFFIXE=$(date +%s)
DEMAIN=$("$PY" -c "import datetime; print(datetime.date.today() + datetime.timedelta(days=1))")

echo "1. Médecin : inscription, connexion, disponibilités"
appel POST /auth/register/medecin "" \
  "{\"nom\":\"Dr Demo $SUFFIXE\",\"specialite\":\"Generaliste\",\"email\":\"medecin.$SUFFIXE@hopital.tn\",\"motDePasse\":\"medecin-demo-2026\",\"code\":\"MED-2026\"}"
attendu 201 "inscription du médecin"
appel POST /auth/login "" "{\"email\":\"medecin.$SUFFIXE@hopital.tn\",\"motDePasse\":\"medecin-demo-2026\"}"
attendu 200 "connexion du médecin"
MEDECIN=$(lire 'd["token"]')
MEDECIN_ID=$(lire 'd["medecinId"]')
appel PUT "/medecins/$MEDECIN_ID/disponibilites" "$MEDECIN" "[{\"jour\":\"$DEMAIN\",\"creneau\":\"08:00-12:00\"}]"
attendu 200 "disponibilités du médecin $MEDECIN_ID le $DEMAIN"

echo "2. Réception : connexion, fiche patient, rendez-vous"
appel POST /auth/token/ "" '{"username":"reception","password":"reception-demo-2026"}'
attendu 200 "connexion de la réception"
RECEPTION=$(lire 'd["access"]')
REFRESH=$(lire 'd["refresh"]')
appel POST /api/patients/ "$RECEPTION" \
  "{\"nom\":\"Demo\",\"prenom\":\"Patient $SUFFIXE\",\"date_naissance\":\"1990-05-17\",\"telephone\":\"+216 20 000 000\",\"assurance\":\"CNAM\"}"
attendu 201 "création du patient"
PATIENT_ID=$(lire 'd["id"]')
appel POST /rendezvous "$RECEPTION" "{\"patientId\":\"$PATIENT_ID\",\"medecinId\":$MEDECIN_ID,\"dateHeure\":\"${DEMAIN}T09:00:00\"}"
attendu 201 "rendez-vous du $DEMAIN à 09:00"
RDV_ID=$(lire 'd["id"]')

echo "3. Médecin : consultation puis clôture (événement Kafka)"
appel POST /consultations "$MEDECIN" "{\"rendezVousId\":$RDV_ID,\"symptomes\":\"Fièvre\",\"diagnostic\":\"Grippe\"}"
attendu 201 "consultation du rendez-vous $RDV_ID"
CONSULTATION_ID=$(lire 'd["_id"]')
appel PUT "/consultations/$CONSULTATION_ID/terminer" "$MEDECIN"
attendu 200 "consultation $CONSULTATION_ID terminée"

echo "4. Comptable : la facture apparaît, paiement"
appel POST /auth/login "" "{\"email\":\"$COMPTABLE_EMAIL\",\"motDePasse\":\"$COMPTABLE_PASSWORD\"}"
attendu 200 "connexion du comptable"
COMPTABLE=$(lire 'd["token"]')
attendre_factures "$PATIENT_ID" 1
FACTURE_ID=$(lire 'd[0]["id"]')
echo "  ok   facture $FACTURE_ID : $(lire 'd[0]["montant"]') DT, $(lire 'd[0]["statut"]'), consultation $(lire 'd[0]["consultationId"]')"
[ "$(lire 'd[0]["consultationId"]')" = "$CONSULTATION_ID" ] || { echo "ÉCHEC : mauvaise consultation"; exit 1; }
appel PUT "/factures/$FACTURE_ID/paiement" "$COMPTABLE" '{"modePaiement":"CARTE"}'
attendu 200 "paiement de la facture $FACTURE_ID"
[ "$(lire 'd["statut"]')" = PAYEE ] || { echo "ÉCHEC : statut $(lire 'd["statut"]')"; exit 1; }
appel PUT "/factures/$FACTURE_ID/paiement" "$COMPTABLE" '{"modePaiement":"CARTE"}'
attendu 409 "second paiement refusé"

echo "5. Contrôles d'accès à la passerelle et à la facturation"
appel GET /factures
attendu 401 "sans jeton"
appel GET /factures "$REFRESH"
attendu 401 "jeton refresh refusé"
appel GET /factures "$MEDECIN"
attendu 403 "médecin sans accès aux factures"
appel GET /factures "$RECEPTION"
attendu 403 "réception sans accès aux factures"

echo "6. Test de panne : facturation arrêtée pendant la clôture d'une consultation"
docker compose stop ms-facturation-service >/dev/null 2>&1
echo "  ok   ms-facturation-service arrêté"
appel POST /rendezvous "$RECEPTION" "{\"patientId\":\"$PATIENT_ID\",\"medecinId\":$MEDECIN_ID,\"dateHeure\":\"${DEMAIN}T09:30:00\"}"
attendu 201 "second rendez-vous à 09:30"
RDV2_ID=$(lire 'd["id"]')
appel POST /consultations "$MEDECIN" "{\"rendezVousId\":$RDV2_ID,\"symptomes\":\"Toux\",\"diagnostic\":\"Bronchite\"}"
attendu 201 "seconde consultation"
CONSULTATION2_ID=$(lire 'd["_id"]')
appel PUT "/consultations/$CONSULTATION2_ID/terminer" "$MEDECIN"
attendu 200 "seconde consultation terminée pendant la panne"
docker compose start ms-facturation-service >/dev/null 2>&1
echo "  ..   ms-facturation-service redémarré, attente de la facture (Kafka a gardé l'événement)"
attendre_factures "$PATIENT_ID" 2
[ "$(lire "'$CONSULTATION2_ID' in [f['consultationId'] for f in d]")" = True ] \
  || { echo "ÉCHEC : pas de facture pour la consultation $CONSULTATION2_ID : $CORPS"; exit 1; }
echo "  ok   facture de la consultation $CONSULTATION2_ID créée après le redémarrage"

echo
echo "Parcours complet réussi."
