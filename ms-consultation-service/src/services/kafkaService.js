// Publie la clôture d'une consultation sur Kafka
const { Kafka, logLevel } = require("kafkajs");
const Consultation = require("../models/Consultation");

const TOPIC = "consultation-terminee";
let connexion;

// Une seule connexion, ouverte au premier envoi
const producteur = () => {
    connexion ??= (async () => {
        const kafka = new Kafka({
            clientId: "ms-consultation-service",
            brokers: process.env.KAFKA_BROKERS.split(","),
            retry: { retries: 2 },
            logLevel: logLevel.NOTHING,
        });
        const p = kafka.producer();
        await p.connect();
        return p;
    })().catch((e) => {
        connexion = undefined; // on réessaiera
        throw e;
    });
    return connexion;
};

// Ne lève jamais d'erreur : la clôture réussit même si Kafka est en panne
const publierTerminee = async (consultation) => {
    if (!process.env.KAFKA_BROKERS) return;
    try {
        const p = await producteur();
        await p.send({
            topic: TOPIC,
            messages: [{ key: String(consultation._id), value: JSON.stringify(consultation.resume()) }],
        });
        await Consultation.updateOne({ _id: consultation._id }, { evenementPublie: true });
        console.log(`Kafka : consultation ${consultation._id} publiée`);
    } catch (e) {
        console.error("Kafka indisponible, nouvel essai plus tard :", e.message);
    }
};

// Renvoie régulièrement les événements qui ne sont pas partis
const demarrerRenvoi = (delai = 30000) => {
    if (!process.env.KAFKA_BROKERS) return console.log("Kafka désactivé (KAFKA_BROKERS vide)");
    let enCours = false;
    setInterval(async () => {
        if (enCours) return;
        enCours = true;
        try {
            const attente = await Consultation.find({ statut: "TERMINEE", evenementPublie: { $ne: true } });
            for (const c of attente) await publierTerminee(c);
        } catch (e) {
            console.error("Renvoi Kafka :", e.message);
        }
        enCours = false;
    }, delai);
};

module.exports = { publierTerminee, demarrerRenvoi };