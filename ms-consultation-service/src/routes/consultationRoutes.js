const express = require("express");
const jwt = require("jsonwebtoken");
const controller = require("../controllers/consultationController");

// Vérifie le jeton (médecin ou réception : HS256, même secret)
const authentifier = (req, res, next) => {
    const [type, token] = (req.headers.authorization || "").split(" ");
    if (type !== "Bearer" || !token) {
        return res.status(401).json({ message: "Jeton manquant" });
    }
    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch {
        return res.status(401).json({ message: "Jeton invalide ou expiré" });
    }
    // les jetons de rafraîchissement du service patient ne donnent aucun accès
    if (req.user.token_type === "refresh") {
        return res.status(401).json({ message: "Jeton invalide ou expiré" });
    }
    // un patient n'a accès à aucune consultation (données médicales), même par les routes de facturation
    if (req.user.role === "PATIENT") {
        return res.status(403).json({ message: "Accès refusé aux patients" });
    }
    next();
};

const reserverMedecin = (req, res, next) => {
    if (req.user.role !== "MEDECIN" || !req.user.medecinId) {
        return res.status(403).json({ message: "Accès réservé aux médecins" });
    }
    next();
};

// Transmet les erreurs des fonctions async au gestionnaire d'app.js
const gerer = (fn) => (req, res, next) => fn(req, res).catch(next);

const router = express.Router();
router.use(authentifier);

// Facturation : médecin ou réception. À déclarer avant "/:id"
router.get("/facturation", gerer(controller.aFacturer));
router.get("/:id/facturation", gerer(controller.resumeFacturation));

router.use(reserverMedecin);
router.post("/", gerer(controller.creer));
router.get("/", gerer(controller.historique));
router.get("/patient/:patientId", gerer(controller.historiquePatient)); // avant "/:id"
router.get("/:id", gerer(controller.trouver));
router.put("/:id", gerer(controller.modifier));
router.put("/:id/terminer", gerer(controller.terminer));

module.exports = router;