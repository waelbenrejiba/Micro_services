// Tests sans vraie base ni vrai Kafka :
// - le modèle Mongoose est remplacé par des fonctions de test (mock.method) ;
// - le service rendez-vous est un petit serveur HTTP local dont on choisit la réponse ;
// - KAFKA_BROKERS est vide : publierTerminee ne fait rien.
const { test, before, after, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "secret-de-test-assez-long-pour-hs256-0123456789";
delete process.env.KAFKA_BROKERS;

const Consultation = require("../src/models/Consultation");

// ----- faux service rendez-vous -----
let reponseRdv;     // (req, res) => ... : ce que répond le faux service
let appelsRdv = 0;
const rdv = http.createServer((req, res) => {
    appelsRdv++;
    reponseRdv(req, res);
});
const repondreOk = (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ id: 5, medecinId: 7, patientId: "patient-1", statut: "CONFIRME" }));
};
const couperConnexion = (req) => req.socket.destroy();

// ----- application -----
let app, disjoncteur, adresse;
let serveurApp;

before(async () => {
    await new Promise((ok) => rdv.listen(0, "127.0.0.1", ok));
    process.env.RDV_URL = `http://127.0.0.1:${rdv.address().port}`;
    app = require("../src/app");
    ({ disjoncteur } = require("../src/services/rendezvousService"));
    await new Promise((ok) => { serveurApp = app.listen(0, "127.0.0.1", ok); });
    adresse = `http://127.0.0.1:${serveurApp.address().port}`;
});

after(() => {
    disjoncteur.shutdown(); // arrête ses minuteries
    serveurApp.close();
    rdv.closeAllConnections();
    rdv.close();
});

beforeEach(() => {
    appelsRdv = 0;
    reponseRdv = repondreOk;
    mock.restoreAll();
});

const jeton = (claims) => "Bearer " + jwt.sign(claims, process.env.JWT_SECRET, { algorithm: "HS256" });
const MEDECIN = jeton({ sub: "medecin@hopital.tn", role: "MEDECIN", medecinId: 7 });
const RECEPTION = jeton({ user_id: 1, token_type: "access" }); // jeton du service patient : pas de rôle

const appel = (methode, chemin, { auth, corps } = {}) =>
    fetch(adresse + chemin, {
        method: methode,
        headers: { "Content-Type": "application/json", ...(auth && { Authorization: auth }) },
        body: corps && JSON.stringify(corps),
    });

// Consultation.find(...).sort(...) renvoie la liste ; on garde le filtre reçu
const simulerFind = (liste) => {
    const recu = {};
    mock.method(Consultation, "find", (filtre) => {
        recu.filtre = filtre;
        return { sort: async () => liste };
    });
    return recu;
};

// ----- historique d'un patient -----

test("GET /consultations/patient/:patientId renvoie l'historique du patient", async () => {
    const recu = simulerFind([{ _id: "c1", patientId: "patient-1" }]);
    const rep = await appel("GET", "/consultations/patient/patient-1", { auth: MEDECIN });
    assert.equal(rep.status, 200);
    assert.deepEqual(await rep.json(), [{ _id: "c1", patientId: "patient-1" }]);
    assert.deepEqual(recu.filtre, { patientId: "patient-1" });
});

test("GET /consultations/patient/:patientId : 401 sans jeton, 403 si pas médecin", async () => {
    simulerFind([]);
    assert.equal((await appel("GET", "/consultations/patient/patient-1")).status, 401);
    assert.equal((await appel("GET", "/consultations/patient/patient-1", { auth: RECEPTION })).status, 403);
});

test("GET /consultations?patientId= reste disponible", async () => {
    const recu = simulerFind([]);
    const rep = await appel("GET", "/consultations?patientId=patient-2", { auth: MEDECIN });
    assert.equal(rep.status, 200);
    assert.deepEqual(recu.filtre, { patientId: "patient-2" });
});

// ----- rôle PATIENT : aucun accès -----

test("un patient est refusé (403) partout, y compris sur ses propres données et la facturation", async () => {
    const PATIENT_A = jeton({ user_id: 5, token_type: "access", role: "PATIENT", patientId: "patient-a" });
    const find = mock.method(Consultation, "find", () => ({ sort: async () => [] }));
    const findById = mock.method(Consultation, "findById", async () => null);
    const routes = [
        ["GET", "/consultations/facturation"],
        ["GET", "/consultations/facturation?patientId=patient-a"],
        ["GET", "/consultations/c1/facturation"],
        ["GET", "/consultations/patient/patient-a"],
        ["GET", "/consultations/patient/patient-b"],
        ["GET", "/consultations?patientId=patient-a"],
        ["GET", "/consultations/c1"],
        ["POST", "/consultations"],
        ["PUT", "/consultations/c1"],
        ["PUT", "/consultations/c1/terminer"],
    ];
    for (const [methode, chemin] of routes) {
        const rep = await appel(methode, chemin, { auth: PATIENT_A, corps: methode === "GET" ? undefined : {} });
        assert.equal(rep.status, 403, `${methode} ${chemin}`);
    }
    assert.equal(find.mock.callCount(), 0); // la base n'est même pas lue
    assert.equal(findById.mock.callCount(), 0);
    assert.equal(appelsRdv, 0);
});

// ----- appel vers rendez-vous : nouvel essai et disjoncteur -----

const creerConsultation = () => {
    mock.method(Consultation, "create", async (doc) => ({ _id: "c-nouvelle", ...doc }));
    return appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, symptomes: "toux" } });
};

test("connexion coupée : nouvel essai, puis consultation créée", async () => {
    let premier = true;
    reponseRdv = (req, res) => {
        if (premier) { premier = false; return couperConnexion(req); }
        repondreOk(req, res);
    };
    const rep = await creerConsultation();
    assert.equal(rep.status, 201);
    assert.equal(appelsRdv, 2);
});

test("timeout de 2 s : aucun nouvel essai", async () => {
    reponseRdv = (req, res) => setTimeout(() => repondreOk(req, res), 2500);
    const rep = await creerConsultation();
    assert.equal(rep.status, 503);
    assert.match((await rep.json()).message, /trop lent/);
    assert.equal(appelsRdv, 1);
});

test("404 de rendez-vous : pas de nouvel essai", async () => {
    reponseRdv = (req, res) => { res.statusCode = 404; res.end(); };
    const rep = await creerConsultation();
    assert.equal(rep.status, 404);
    assert.equal(appelsRdv, 1);
});

test("rendez-vous en panne : le disjoncteur s'ouvre et n'appelle plus le service", async () => {
    reponseRdv = couperConnexion;
    let message;
    for (let i = 0; i < 10 && !disjoncteur.opened; i++) {
        const rep = await creerConsultation();
        assert.equal(rep.status, 503);
    }
    assert.ok(disjoncteur.opened, "le disjoncteur devrait être ouvert");

    const avant = appelsRdv;
    const rep = await creerConsultation();
    message = (await rep.json()).message;
    assert.equal(rep.status, 503);
    assert.match(message, /disjoncteur ouvert/);
    assert.equal(appelsRdv, avant); // réponse immédiate, sans appel

    const metriques = await (await fetch(adresse + "/metrics")).text();
    assert.match(metriques, /resilience4j_circuitbreaker_state\{name="rendezvous",state="open"\} 1/);
    assert.match(metriques, /resilience4j_circuitbreaker_state\{name="rendezvous",state="closed"\} 0/);
});

// Cas réel : un service arrêté donne un échec toutes les 2 s environ (timeout de 2 s + trajet).
// Avec une fenêtre de 10 s, elle ne contenait jamais 5 appels et le disjoncteur ne s'ouvrait
// jamais (constaté via la passerelle). Disjoncteur à part,
// mêmes réglages, pour ne pas compter les appels des tests précédents.
test("échecs toutes les 2,1 s : le disjoncteur s'ouvre quand même", async () => {
    const CircuitBreaker = require("opossum");
    const { OPTIONS_DISJONCTEUR } = require("../src/services/rendezvousService");
    const echecLent = () => new Promise((_, ko) =>
        setTimeout(() => ko(Object.assign(new Error("trop lent"), { panne: true })), 2100));
    const essai = new CircuitBreaker(echecLent, OPTIONS_DISJONCTEUR);
    try {
        for (let i = 0; i < 7 && !essai.opened; i++) await essai.fire().catch(() => {});
        assert.ok(essai.opened, "le disjoncteur devrait être ouvert");
    } finally {
        essai.shutdown();
    }
});
