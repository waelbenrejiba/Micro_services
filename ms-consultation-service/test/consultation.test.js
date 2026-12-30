// Tests sans vraie base ni vrai Kafka :
// - le modèle Mongoose est remplacé par des fonctions de test (mock.method) ;
// - le service rendez-vous est un petit serveur HTTP local dont on choisit la réponse ;
// - KAFKA_BROKERS est vide, sauf dans le test de l'événement, où le producteur kafkajs est simulé.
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
const repondreRdv = (contenu) => (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ id: 5, medecinId: 7, patientId: "patient-1", statut: "CONFIRME", ...contenu }));
};

// ----- application -----
let adresse, serveurApp;

before(async () => {
    await new Promise((ok) => rdv.listen(0, "127.0.0.1", ok));
    process.env.RDV_URL = `http://127.0.0.1:${rdv.address().port}`;
    const app = require("../src/app");
    await new Promise((ok) => { serveurApp = app.listen(0, "127.0.0.1", ok); });
    adresse = `http://127.0.0.1:${serveurApp.address().port}`;
});

after(() => {
    serveurApp.close();
    rdv.closeAllConnections();
    rdv.close();
});

beforeEach(() => {
    appelsRdv = 0;
    reponseRdv = repondreRdv({});
    mock.restoreAll();
});

const jeton = (claims) => "Bearer " + jwt.sign(claims, process.env.JWT_SECRET, { algorithm: "HS256" });
const MEDECIN = jeton({ sub: "medecin@hopital.tn", role: "MEDECIN", medecinId: 7 });
const PATIENT = jeton({ user_id: 5, token_type: "access", role: "PATIENT", patientId: "patient-1" });
const COMPTABLE = jeton({ sub: "comptable@hopital.tn", role: "COMPTABLE" });

const appel = (methode, chemin, { auth, corps } = {}) =>
    fetch(adresse + chemin, {
        method: methode,
        headers: { "Content-Type": "application/json", ...(auth && { Authorization: auth }) },
        body: corps && JSON.stringify(corps),
    });

// Consultation.find(...).sort(...) renvoie la liste ; on garde le filtre reçu
const simulerFind = (liste) => {
    const recu = {};
    const find = mock.method(Consultation, "find", (filtre) => {
        recu.filtre = filtre;
        return { sort: async () => liste };
    });
    recu.find = find;
    return recu;
};

// Une consultation déjà en base, renvoyée par findById
const simulerConsultation = (champs) => {
    const doc = {
        _id: "c1", rendezVousId: 5, patientId: "patient-1", medecinId: 7, statut: "EN_COURS",
        symptomes: "toux", diagnostic: "rhume", ...champs,
        set(valeurs) { Object.assign(this, valeurs); },
        async save() { this.sauvee = true; return this; },
        resume() { return Consultation.prototype.resume.call(this); },
    };
    mock.method(Consultation, "findById", async () => doc);
    return doc;
};

const SAISIE = { symptomes: "toux", diagnostic: "rhume", notes: "repos", ordonnance: [] };

// ----- liste : toujours limitée au médecin connecté -----

test("GET /consultations sans patientId : toutes les consultations du médecin connecté, et seulement elles", async () => {
    const recu = simulerFind([{ _id: "c1", medecinId: 7 }]);
    const rep = await appel("GET", "/consultations", { auth: MEDECIN });
    assert.equal(rep.status, 200);
    assert.deepEqual(await rep.json(), [{ _id: "c1", medecinId: 7 }]);
    assert.deepEqual(recu.filtre, { medecinId: 7 });
});

test("GET /consultations?patientId= : historique de ce patient avec ce médecin", async () => {
    const recu = simulerFind([]);
    const rep = await appel("GET", "/consultations?patientId=patient-2", { auth: MEDECIN });
    assert.equal(rep.status, 200);
    assert.deepEqual(recu.filtre, { medecinId: 7, patientId: "patient-2" });
});

test("GET /consultations : un medecinId dans l'adresse ne change pas le filtre", async () => {
    const recu = simulerFind([]);
    await appel("GET", "/consultations?medecinId=8", { auth: MEDECIN });
    assert.deepEqual(recu.filtre, { medecinId: 7 });
});

test("GET /consultations : patientId vide ou répété donne 400, sans lire la base", async () => {
    const recu = simulerFind([]);
    for (const requete of ["?patientId=", "?patientId=a&patientId=b"]) {
        const rep = await appel("GET", "/consultations" + requete, { auth: MEDECIN });
        assert.equal(rep.status, 400, requete);
        assert.ok((await rep.json()).message);
    }
    assert.equal(recu.find.mock.callCount(), 0);
});

// ----- création -----

test("POST /consultations : rendez-vous du médecin, consultation créée avec le patient du rendez-vous", async () => {
    const create = mock.method(Consultation, "create", async (doc) => ({ _id: "c-nouvelle", ...doc }));
    const rep = await appel("POST", "/consultations", {
        auth: MEDECIN,
        corps: { rendezVousId: 5, ...SAISIE, patientId: "faux", medecinId: 99, statut: "TERMINEE" },
    });
    assert.equal(rep.status, 201);
    const cree = create.mock.calls[0].arguments[0];
    assert.equal(cree.patientId, "patient-1"); // celui du rendez-vous, pas celui du corps
    assert.equal(cree.medecinId, 7);
    assert.equal(cree.statut, undefined);      // le client ne choisit pas le statut
});

test("POST /consultations : le rendez-vous d'un autre médecin est refusé", async () => {
    const create = mock.method(Consultation, "create", async (doc) => doc);
    // le vrai service rendez-vous répond 404 au médecin pour le rendez-vous d'un autre
    reponseRdv = (req, res) => { res.statusCode = 404; res.end(); };
    let rep = await appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, ...SAISIE } });
    assert.equal(rep.status, 404);
    // et si jamais il le renvoyait quand même, le contrôle local refuse
    reponseRdv = repondreRdv({ medecinId: 8 });
    rep = await appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, ...SAISIE } });
    assert.equal(rep.status, 403);
    assert.equal(create.mock.callCount(), 0);
});

test("POST /consultations : le jeton du médecin est relayé au service rendez-vous", async () => {
    let recu;
    reponseRdv = (req, res) => { recu = req.headers.authorization; repondreRdv({})(req, res); };
    mock.method(Consultation, "create", async (doc) => doc);
    await appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, ...SAISIE } });
    assert.equal(recu, MEDECIN);
});

test("POST /consultations : 409 si le rendez-vous a déjà une consultation", async () => {
    mock.method(Consultation, "create", async () => {
        throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    });
    const rep = await appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, ...SAISIE } });
    assert.equal(rep.status, 409);
    assert.match((await rep.json()).message, /déjà une consultation/);
});

test("POST /consultations : 409 si le rendez-vous est annulé", async () => {
    reponseRdv = repondreRdv({ statut: "ANNULE" });
    const create = mock.method(Consultation, "create", async (doc) => doc);
    const rep = await appel("POST", "/consultations", { auth: MEDECIN, corps: { rendezVousId: 5, ...SAISIE } });
    assert.equal(rep.status, 409);
    assert.equal(create.mock.callCount(), 0);
});

test("POST /consultations : 400 sans rendezVousId", async () => {
    const rep = await appel("POST", "/consultations", { auth: MEDECIN, corps: SAISIE });
    assert.equal(rep.status, 400);
    assert.equal(appelsRdv, 0);
});

// ----- lecture, modification, clôture -----

test("GET et PUT /consultations/:id : la consultation d'un autre médecin est refusée", async () => {
    const doc = simulerConsultation({ medecinId: 8 });
    assert.equal((await appel("GET", "/consultations/c1", { auth: MEDECIN })).status, 404);
    assert.equal((await appel("PUT", "/consultations/c1", { auth: MEDECIN, corps: SAISIE })).status, 403);
    assert.equal((await appel("PUT", "/consultations/c1/terminer", { auth: MEDECIN })).status, 403);
    assert.equal(doc.sauvee, undefined);
    assert.equal(doc.statut, "EN_COURS");
});

test("PUT /consultations/:id enregistre la saisie, le statut reste EN_COURS", async () => {
    const doc = simulerConsultation({});
    const rep = await appel("PUT", "/consultations/c1", {
        auth: MEDECIN, corps: { ...SAISIE, diagnostic: "angine", statut: "TERMINEE", medecinId: 8 },
    });
    assert.equal(rep.status, 200);
    assert.equal(doc.diagnostic, "angine");
    assert.equal(doc.statut, "EN_COURS");
    assert.equal(doc.medecinId, 7);
});

test("PUT /consultations/:id/terminer : TERMINEE avec une date de fin", async () => {
    const doc = simulerConsultation({});
    const rep = await appel("PUT", "/consultations/c1/terminer", { auth: MEDECIN });
    assert.equal(rep.status, 200);
    assert.equal(doc.statut, "TERMINEE");
    assert.ok(doc.dateFin instanceof Date);
});

test("consultation terminée : 409 pour la modifier ou la terminer une seconde fois", async () => {
    const doc = simulerConsultation({ statut: "TERMINEE", dateFin: new Date() });
    let rep = await appel("PUT", "/consultations/c1", { auth: MEDECIN, corps: { ...SAISIE, diagnostic: "autre" } });
    assert.equal(rep.status, 409);
    rep = await appel("PUT", "/consultations/c1/terminer", { auth: MEDECIN });
    assert.equal(rep.status, 409);
    assert.equal(doc.diagnostic, "rhume");
    assert.equal(doc.sauvee, undefined);
});

// ----- rôles -----

test("un patient est refusé (403) partout, y compris sur ses propres données et la facturation", async () => {
    const find = mock.method(Consultation, "find", () => ({ sort: async () => [] }));
    const findById = mock.method(Consultation, "findById", async () => null);
    const routes = [
        ["GET", "/consultations"],
        ["GET", "/consultations?patientId=patient-1"],
        ["GET", "/consultations/facturation"],
        ["GET", "/consultations/c1/facturation"],
        ["GET", "/consultations/c1"],
        ["POST", "/consultations"],
        ["PUT", "/consultations/c1"],
        ["PUT", "/consultations/c1/terminer"],
    ];
    for (const [methode, chemin] of routes) {
        const rep = await appel(methode, chemin, { auth: PATIENT, corps: methode === "GET" ? undefined : {} });
        assert.equal(rep.status, 403, `${methode} ${chemin}`);
    }
    assert.equal(find.mock.callCount(), 0); // la base n'est même pas lue
    assert.equal(findById.mock.callCount(), 0);
    assert.equal(appelsRdv, 0);
});

test("le comptable ne lit pas les consultations (403), sans jeton : 401", async () => {
    const find = mock.method(Consultation, "find", () => ({ sort: async () => [] }));
    assert.equal((await appel("GET", "/consultations", { auth: COMPTABLE })).status, 403);
    assert.equal((await appel("GET", "/consultations/c1", { auth: COMPTABLE })).status, 403);
    assert.equal((await appel("GET", "/consultations")).status, 401);
    assert.equal(find.mock.callCount(), 0);
});

// ----- événement Kafka -----

test("l'événement consultation-terminee ne contient aucune donnée médicale", async () => {
    const { Kafka } = require("kafkajs");
    const envoyes = [];
    mock.method(Kafka.prototype, "producer", () => ({
        connect: async () => {},
        send: async (message) => { envoyes.push(message); },
    }));
    mock.method(Consultation, "updateOne", async () => ({}));
    const consultation = new Consultation({
        rendezVousId: 5, patientId: "patient-1", medecinId: 7, statut: "TERMINEE", dateFin: new Date(),
        symptomes: "fièvre", diagnostic: "grippe", notes: "notes privées",
        ordonnance: [{ medicament: "Paracétamol", posologie: "1 g x 3", duree: "5 jours" }],
    });

    process.env.KAFKA_BROKERS = "kafka-de-test:9092";
    try {
        const { publierTerminee } = require("../src/services/kafkaService");
        await publierTerminee(consultation);
    } finally {
        delete process.env.KAFKA_BROKERS;
    }

    assert.equal(envoyes.length, 1);
    assert.equal(envoyes[0].topic, "consultation-terminee");
    const evenement = JSON.parse(envoyes[0].messages[0].value);
    // le contrat de l'événement, et rien d'autre
    assert.deepEqual(Object.keys(evenement).sort(),
        ["consultationId", "dateFin", "medecinId", "patientId", "rendezVousId", "statut"]);
    const texte = envoyes[0].messages[0].value;
    for (const medical of ["fièvre", "grippe", "notes privées", "Paracétamol", "symptomes", "diagnostic", "ordonnance"]) {
        assert.ok(!texte.includes(medical), `"${medical}" ne doit pas partir vers Kafka`);
    }
});
