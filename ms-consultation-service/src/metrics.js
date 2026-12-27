// Métriques Prometheus, exposées sur GET /metrics
const client = require("prom-client");

client.collectDefaultMetrics(); // mémoire, CPU, boucle d'événements de Node

// Même nom et mêmes étiquettes que les services Spring (Micrometer) :
// le tableau de bord Grafana utilise une seule requête pour tous les services.
const dureeRequetes = new client.Histogram({
    name: "http_server_requests_seconds",
    help: "Durée des requêtes HTTP",
    labelNames: ["method", "uri", "status"],
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});

// Mesure chaque requête. "uri" est le chemin de la route (/consultations/:id) et non
// l'adresse réelle, pour ne pas créer une série par identifiant.
const mesurer = (req, res, next) => {
    if (req.path === "/metrics") return next();
    const fin = dureeRequetes.startTimer();
    res.on("finish", () => {
        const uri = (req.baseUrl || "") + (req.route?.path ?? "") || "AUTRE";
        fin({ method: req.method, uri, status: res.statusCode });
    });
    next();
};

const exposer = async (req, res) => {
    res.set("Content-Type", client.register.contentType);
    res.end(await client.register.metrics());
};

// État d'un disjoncteur opossum, sous le même nom que Resilience4j (services Spring) :
// le panneau "Disjoncteurs" de Grafana l'affiche sans modification. 1 = état actuel, 0 sinon.
const suivreDisjoncteur = (disjoncteur) => {
    new client.Gauge({
        name: "resilience4j_circuitbreaker_state",
        help: "État du disjoncteur (1 = état actuel)",
        labelNames: ["name", "state"],
        collect() {
            const actuel = disjoncteur.opened ? "open" : disjoncteur.halfOpen ? "half_open" : "closed";
            for (const state of ["closed", "open", "half_open"]) {
                this.set({ name: disjoncteur.name, state }, state === actuel ? 1 : 0);
            }
        },
    });
};

module.exports = { mesurer, exposer, suivreDisjoncteur };
