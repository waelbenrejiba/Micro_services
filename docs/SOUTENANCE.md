# Soutenance : démonstration de 10 minutes

## Avant de commencer (la veille ou 15 minutes avant)

```bash
docker compose up -d --build        # 3 à 5 minutes la première fois
docker compose ps                   # tout "healthy" (api-gateway n'a pas de healthcheck)
# préchauffe les services et vérifie le parcours par l'API, sans arrêter aucun service :
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD/postman:/etc/newman" postman/newman:6-alpine run hopital.postman_collection.json --env-var baseUrl=http://host.docker.internal:8080
```

`scripts/demo-e2e.sh` n'est lancé qu'à l'étape « Panne » : il arrête la facturation, il ne doit jamais tourner
pendant le parcours dans le navigateur.

Ouvrir dans le navigateur, chacun dans un onglet : http://localhost:4200, http://localhost:8761 (Eureka),
http://localhost:3000 (Grafana, `admin` / `grafana-demo-2026`, tableau « Hôpital »), http://localhost:9411 (Zipkin).
Garder un terminal ouvert à la racine du projet.

Comptes : réception `reception` / `reception-demo-2026` ; comptable `comptable@hopital.tn` / `comptable-demo-2026` ;
administrateur `admin@hopital.tn` / `admin-demo-2026` ; code d'inscription médecin `MED-2026`.

Pour changer de rôle : bouton « Déconnexion », puis se reconnecter.

## Déroulé

| Min. | Étape | Quoi faire | Si ça échoue |
|---|---|---|---|
| 0:00 | Architecture | Montrer le schéma du README racine : 5 services métier, une base chacun, passerelle, Eureka, configuration, Kafka | — |
| 1:00 | Eureka | Onglet Eureka : patient, médecin, rendez-vous, consultation, facturation et passerelle, une instance chacun | Service absent : `docker compose ps`, puis `docker compose restart <service>` et attendre 30 s |
| 2:00 | Médecin | Page de connexion → « Inscription médecin » (code `MED-2026`) → connexion → « Mon planning » : ajouter la date de demain, `09:00-12:00`, enregistrer | Message « Service indisponible » : attendre 30 s (inscription Eureka) et recommencer |
| 3:00 | Patient | Déconnexion → « Créer un compte patient » → connexion avec l'e-mail → « Mes rendez-vous » : choisir le médecin, demain, 10:00, « Réserver ». Montrer « Reporter » | « Aucun créneau » : vérifier la date du planning du médecin (même jour) |
| 4:00 | Sécurité patient | Dans l'éditeur (fichiers ouverts à l'avance), montrer les tests patient A / patient B : `ms-patient-service/patients/test_comptes.py` (`test_un_patient_ne_voit_que_sa_fiche_et_n_ecrit_rien`), `RendezVousApiTest.unPatientNAccedePasAuxRendezVousDUnAutre` (404 pour le rendez-vous d'un autre, 403 pour un rendez-vous à son nom), `FactureApiTest.patientNeVoitPasLesFacturesDUnAutre`, et `test_securite_comptes.py` (fiche supprimée : le compte n'a plus accès à rien) | Fichier introuvable : rechercher le nom du test dans l'éditeur (Ctrl+Maj+F) |
| 5:00 | Réception | Connexion `reception` → « Patients » (fiches, création d'un compte pour une fiche existante) → « Rendez-vous » (tous les rendez-vous) | — |
| 6:00 | Consultation | Connexion médecin → « Mes rendez-vous » → lien « Consultation » → symptômes, diagnostic → « Créer » → « Terminer » | 503 : rendez-vous est arrêté, le disjoncteur est ouvert ; `docker compose start ms-rendezvous-service`, attendre 10 s |
| 7:00 | Facture (événement) | Connexion patient → « Mes factures » : la facture apparaît (60 DT, non payée), sans bouton de paiement. Connexion comptable → « Factures » → filtre « Non payées » → mode → « Payer » | Facture absente : attendre 5 s et changer le filtre (Kafka est asynchrone) ; voir `docker compose logs ms-facturation-service` |
| 8:00 | Panne | Navigateur laissé de côté. Dans le terminal : `bash scripts/demo-e2e.sh` (environ 40 s). Il refait le parcours par l'API puis, à l'étape 8, arrête la facturation, termine une consultation et la redémarre : la facture arrive quand même. Dans Grafana : le service passe DOWN puis UP | Lancer seulement l'étape à la main : `docker compose stop ms-facturation-service`, terminer une consultation, `docker compose start ms-facturation-service` |
| 9:00 | Observabilité | Grafana : requêtes par seconde, p95, erreurs, disjoncteurs, retard Kafka. Zipkin : une trace rendez-vous → médecin | Panneau vide : élargir la période à « 15 dernières minutes » |
| 9:30 | Conclusion | `docs/CONFORMITE.md` : ce qui est fait, et les limites assumées | — |

Si le navigateur pose problème : le même parcours est dans la collection Postman (commande Newman ci-dessus).
`demo-e2e.sh` reste réservé à l'étape « Panne ».

## ms-facturation-service en 2 minutes

**Rôle.** Créer une facture quand une consultation est terminée, la montrer au comptable, à l'administrateur et
au patient concerné, et enregistrer le paiement.

**L'événement.** ms-consultation-service publie `consultation-terminee` dans Kafka (clé : l'identifiant de la
consultation). Le message contient la consultation, le rendez-vous, le patient et le médecin, sans montant. La
facturation l'écoute, vérifie les champs et le statut `TERMINEE`, puis crée une facture `NON_PAYEE` au tarif
configuré (60 DT, dans le serveur de configuration). Aucun appel synchrone vers un autre service.

**Idempotence.** Kafka peut livrer deux fois le même message, et consultation le renvoie tant que l'envoi n'est
pas confirmé. `consultationId` est unique en base : avant d'insérer, on regarde s'il existe déjà. Si deux copies
arrivent en même temps, la contrainte unique refuse la seconde ; on relit alors la base et on ignore le doublon,
sans erreur. Résultat : une seule facture par consultation.

**DLT.** Un message qui ne pourra jamais réussir (JSON illisible, champ manquant, statut autre que `TERMINEE`,
donnée refusée par la base) part tout de suite dans `consultation-terminee-dlt`, sans bloquer les suivants.
L'en-tête `kafka_dlt-exception-cause-fqcn` dit pourquoi.

**Panne.** Si la base est arrêtée, ce n'est pas la faute du message : on réessaie sans limite, avec un délai
croissant, et l'offset n'est validé qu'après l'enregistrement. Si le service lui-même est arrêté, Kafka garde
le message : la facture est créée au redémarrage (test de panne de `demo-e2e.sh`).

**Sécurité.** Jeton JWT HS256 vérifié par le service lui-même (pas seulement par la passerelle), jetons
`refresh` refusés. Comptable et administrateur : tout. Patient : lecture de ses factures seulement (claim
`patientId`) ; la facture d'un autre répond 404, ses factures 403, le paiement 403. Médecin et réception : 403.

## Questions probables

1. **Pourquoi Kafka et pas un appel REST de consultation vers facturation ?**
   Consultation n'a pas à attendre la facturation, ni à échouer si elle est arrêtée. Kafka garde le message
   jusqu'à ce que la facturation le traite.

2. **Que se passe-t-il si le même événement arrive deux fois ?**
   Une seule facture : vérification avant insertion, et contrainte unique sur `consultationId` en cas de
   concurrence. Test `ConsultationTermineeKafkaTest`.

3. **Et si la base de la facturation tombe ?**
   Nouvel essai sans limite, délai croissant ; rien ne part en DLT et rien n'est perdu (test `PanneBaseTest`).

4. **Comment êtes-vous sûrs qu'un patient ne voit pas les données d'un autre ?**
   Chaque service le vérifie à partir du claim `patientId` du jeton, et des tests le prouvent dans patient,
   rendez-vous, consultation et facturation. `demo-e2e.sh` le vérifie aussi à travers la passerelle.

5. **Pourquoi deux services émettent des jetons ?**
   C'est l'existant : médecin gère médecins, comptable et administrateur ; patient (Django) gère patients et
   réception. Même clé `JWT_SECRET` et même claim `role` : tous les services les vérifient de la même façon.

6. **À quoi sert la passerelle si chaque service vérifie le jeton ?**
   Point d'entrée unique, routage par Eureka (`lb://`), premier contrôle du jeton. La vérification dans chaque
   service protège aussi un appel qui ne passerait pas par elle.

7. **Que fait le disjoncteur ?**
   Quand trop d'appels vers un service échouent, il coupe les appels pendant quelques secondes et répond tout de
   suite 503, au lieu d'attendre chaque timeout. On le voit ouvert dans Grafana quand rendez-vous est arrêté.

8. **Pourquoi une configuration centralisée ?**
   Tarif, timeouts et niveaux de log se changent à un seul endroit, sans reconstruire les images. Pas de secret
   dedans ; les services démarrent aussi sans elle (`optional:`).

9. **Comment le montant est-il calculé ?**
   Tarif unique configurable (60 DT), copié dans la facture à sa création : un changement de tarif ne modifie
   pas les anciennes factures.

10. **Que répond la passerelle si un service est arrêté ?**
    Un 503 avec un message JSON clair (« ms-facturation-service est momentanément injoignable… »), jamais un 500.
    Elle relit Eureka toutes les 5 s : le service redémarré est de nouveau joignable en 3 s environ. Elle ne
    réessaie jamais une requête : un paiement (PUT) n'est jamais envoyé deux fois.

11. **Quelles sont les limites ?**
    Pas de traces Zipkin pour Node et Django ; dans le frontend, le personnel voit l'identifiant du patient et non
    son nom ; pas de renouvellement automatique du jeton. La CI, elle, a réussi sur GitHub pour la branche
    `integration` (10 jobs : tests de chaque service, construction du frontend et des images). Tout est
    listé dans `docs/CONFORMITE.md`.
