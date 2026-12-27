const express = require("express");
const consultationRoutes = require("./routes/consultationRoutes");

const { mesurer, exposer, suivreDisjoncteur } = require("./metrics");
const { disjoncteur } = require("./services/rendezvousService");

suivreDisjoncteur(disjoncteur);

const app = express();
app.use(mesurer);
app.use(express.json());

app.get("/health", (req, res) => res.json({ status: "UP" }));
app.get("/metrics", exposer); // lu par Prometheus ; le port 8084 n'est pas publié
app.use("/consultations", consultationRoutes);

// Gestion centralisée des erreurs
app.use((err, req, res, next) => {
    if (err.code === 11000) {
        return res.status(409).json({ message: "Ce rendez-vous a déjà une consultation" });
    }
    if (err.name === "ValidationError" || err.name === "CastError") {
        return res.status(400).json({ message: err.message });
    }
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ message: status === 500 ? "Erreur interne" : err.message });
});

module.exports = app;