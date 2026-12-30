const Consultation = require("../models/Consultation");
const { trouverRendezVous } = require("../services/rendezvousService");
const { publierTerminee } = require("../services/kafkaService");

// Seuls ces champs viennent du client
const CHAMPS = ["symptomes", "diagnostic", "notes", "ordonnance"];
const saisie = (body = {}) =>
    Object.fromEntries(CHAMPS.filter((c) => body[c] !== undefined).map((c) => [c, body[c]]));

const creer = async (req, res) => {
    const rendezVousId = Number(req.body?.rendezVousId);
    if (!Number.isInteger(rendezVousId) || rendezVousId <= 0) {
        return res.status(400).json({ message: "rendezVousId obligatoire (nombre)" });
    }

    const rdv = await trouverRendezVous(rendezVousId, req.headers.authorization);
    if (rdv.medecinId !== req.user.medecinId) {
        return res.status(403).json({ message: "Ce rendez-vous n'est pas le vôtre" });
    }
    if (rdv.statut !== "CONFIRME") {
        return res.status(409).json({ message: "Ce rendez-vous est annulé" });
    }

    const consultation = await Consultation.create({
        ...saisie(req.body),
        rendezVousId,
        patientId: rdv.patientId,
        medecinId: rdv.medecinId,
    });
    res.status(201).json(consultation);
};

const trouver = async (req, res) => {
    const consultation = await Consultation.findById(req.params.id);
    if (!consultation || consultation.medecinId !== req.user.medecinId) {
        return res.status(404).json({ message: "Consultation introuvable" });
    }
    res.json(consultation);
};

// Toujours limité au médecin connecté ; patientId facultatif
const historique = async (req, res) => {
    const filtre = { medecinId: req.user.medecinId };
    const { patientId } = req.query;
    if (patientId !== undefined) {
        // vide ou répété (?patientId=a&patientId=b donne un tableau) : refusé
        if (typeof patientId !== "string" || !patientId) {
            return res.status(400).json({ message: "patientId invalide" });
        }
        filtre.patientId = patientId;
    }
    res.json(await Consultation.find(filtre).sort({ createdAt: -1 }));
};

const modifier = async (req, res) => {
    const consultation = await Consultation.findById(req.params.id);
    if (!consultation) return res.status(404).json({ message: "Consultation introuvable" });
    if (consultation.medecinId !== req.user.medecinId) {
        return res.status(403).json({ message: "Seul son auteur peut la modifier" });
    }
    if (consultation.statut === "TERMINEE") {
        return res.status(409).json({ message: "Consultation terminée : modification impossible" });
    }
    consultation.set(saisie(req.body));
    res.json(await consultation.save());
};

const terminer = async (req, res) => {
    const consultation = await Consultation.findById(req.params.id);
    if (!consultation) return res.status(404).json({ message: "Consultation introuvable" });
    if (consultation.medecinId !== req.user.medecinId) {
        return res.status(403).json({ message: "Seul son auteur peut la terminer" });
    }
    if (consultation.statut === "TERMINEE") {
        return res.status(409).json({ message: "Consultation déjà terminée" });
    }
    consultation.set({ statut: "TERMINEE", dateFin: new Date() });
    await consultation.save();
    publierTerminee(consultation); // sans await : le médecin n'attend pas Kafka
    res.json(consultation);
};

// Pour la facturation : voir resume() dans le modèle
const aFacturer = async (req, res) => {
    const filtre = { statut: "TERMINEE" };
    if (typeof req.query.patientId === "string") filtre.patientId = req.query.patientId;
    const liste = await Consultation.find(filtre).sort({ dateFin: -1 });
    res.json(liste.map((c) => c.resume()));
};

const resumeFacturation = async (req, res) => {
    const consultation = await Consultation.findById(req.params.id);
    if (!consultation) return res.status(404).json({ message: "Consultation introuvable" });
    if (consultation.statut !== "TERMINEE") {
        return res.status(409).json({ message: "Consultation pas encore terminée" });
    }
    res.json(consultation.resume());
};

module.exports = { creer, trouver, historique, modifier, terminer, aFacturer, resumeFacturation };