// Appel au service rendez-vous, en relayant le jeton du médecin
const trouverRendezVous = async (id, authorization) => {
    const base = process.env.RDV_URL || "http://localhost:8083";
    let reponse;
    const appel = () =>
        fetch(`${base}/rendezvous/${id}`, {
            headers: { Authorization: authorization },
            signal: AbortSignal.timeout(2000),
        });
    try {
        reponse = await appel().catch(appel); // un nouvel essai
    } catch {
        throw erreur(503, "Service rendez-vous indisponible");
    }
    if (reponse.status === 404) throw erreur(404, "Rendez-vous introuvable");
    if (!reponse.ok) throw erreur(503, `Le service rendez-vous a répondu ${reponse.status}`);
    return reponse.json();
};

const erreur = (status, message) => Object.assign(new Error(message), { status });

module.exports = { trouverRendezVous };