// Appel au service rendez-vous, en relayant le jeton du médecin
const CircuitBreaker = require("opossum");

const ESSAIS = 3; // 1 appel + 2 nouveaux essais
const PAUSE_MS = 200;

const erreur = (status, message, panne = false) => Object.assign(new Error(message), { status, panne });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Nouvel essai seulement si la connexion a échoué : la requête n'a pas été reçue.
// Jamais après un timeout : rendez-vous l'a peut-être reçue et est seulement lent,
// la renvoyer ajouterait de la charge à un service déjà en difficulté.
const appeler = async (id, authorization) => {
    const base = process.env.RDV_URL || "http://localhost:8083";
    for (let essai = 1; ; essai++) {
        let reponse;
        try {
            reponse = await fetch(`${base}/rendezvous/${id}`, {
                headers: { Authorization: authorization },
                signal: AbortSignal.timeout(2000),
            });
        } catch (e) {
            if (e.name === "TimeoutError") {
                throw erreur(503, "Service rendez-vous trop lent (plus de 2 s)", true);
            }
            if (essai < ESSAIS) {
                await pause(PAUSE_MS);
                continue;
            }
            throw erreur(503, "Service rendez-vous indisponible", true);
        }
        if (reponse.status === 404) throw erreur(404, "Rendez-vous introuvable");
        if (reponse.status >= 500) throw erreur(503, `Le service rendez-vous a répondu ${reponse.status}`, true);
        if (!reponse.ok) throw erreur(503, `Le service rendez-vous a répondu ${reponse.status}`);
        return reponse.json();
    }
};

// Disjoncteur : après 50 % d'échecs sur 30 s (au moins 5 appels), il s'ouvre et les appels
// échouent tout de suite pendant 10 s ; ensuite un appel d'essai décide s'il se referme.
// Fenêtre de 30 s et non 10 s : un échec par timeout dure 2 s, une fenêtre de 10 s ne
// contiendrait jamais 5 appels et le disjoncteur ne s'ouvrirait jamais.
// Seules les pannes comptent : un 404 ou un 403 de rendez-vous ne l'ouvre pas.
const OPTIONS_DISJONCTEUR = {
    name: "rendezvous",
    timeout: false, // le délai de 2 s est déjà dans fetch
    errorThresholdPercentage: 50,
    volumeThreshold: 5,
    rollingCountTimeout: 30000,
    resetTimeout: 10000,
    errorFilter: (e) => !e.panne,
};
const disjoncteur = new CircuitBreaker(appeler, OPTIONS_DISJONCTEUR);

const trouverRendezVous = async (id, authorization) => {
    try {
        return await disjoncteur.fire(id, authorization);
    } catch (e) {
        if (e.code === "EOPENBREAKER") {
            throw erreur(503, "Service rendez-vous indisponible (disjoncteur ouvert)");
        }
        throw e;
    }
};

module.exports = { trouverRendezVous, disjoncteur, OPTIONS_DISJONCTEUR };
