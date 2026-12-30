const express = require("express");
const jwt = require("jsonwebtoken");
const controller = require("../controllers/consultationController");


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
    
    if (req.user.token_type === "refresh") {
        return res.status(401).json({ message: "Jeton invalide ou expiré" });
    }
    next();
};

const reserverMedecin = (req, res, next) => {
    if (req.user.role !== "MEDECIN" || !req.user.medecinId) {
        return res.status(403).json({ message: "Accès réservé aux médecins" });
    }
    next();
};


const gerer = (fn) => (req, res, next) => fn(req, res).catch(next);

const router = express.Router();
router.use(authentifier);


const facturation = (req, res, next) =>
    ["ADMIN", "COMPTABLE", "RECEPTIONNISTE"].includes(req.user.role)
        ? next() : res.status(403).json({ message: "Accès refusé" });
router.get("/facturation", facturation, gerer(controller.aFacturer));
router.get("/:id/facturation", facturation, gerer(controller.resumeFacturation));

router.use(reserverMedecin);
router.post("/", gerer(controller.creer));
router.get("/", gerer(controller.historique));
router.get("/:id", gerer(controller.trouver));
router.put("/:id", gerer(controller.modifier));
router.put("/:id/terminer", gerer(controller.terminer));

module.exports = router;