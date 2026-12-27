const mongoose = require("mongoose");

const ligneOrdonnance = new mongoose.Schema(
    {
        medicament: { type: String, required: true },
        posologie: { type: String, required: true },
        duree: String,
    },
    { _id: false }
);

const consultationSchema = new mongoose.Schema(
    {
        rendezVousId: { type: Number, required: true, unique: true },
        patientId: { type: String, required: true, index: true }, // UUID
        medecinId: { type: Number, required: true },
        symptomes: { type: String, required: true },
        diagnostic: { type: String, required: true },
        notes: String,
        ordonnance: [ligneOrdonnance],
        statut: { type: String, enum: ["EN_COURS", "TERMINEE"], default: "EN_COURS" },
        dateFin: Date,
        evenementPublie: { type: Boolean, default: false }, // envoyé à Kafka ?
    },
    { timestamps: true }
);

// Ce que reçoit la facturation : aucune donnée médicale
consultationSchema.methods.resume = function () {
    return {
        consultationId: String(this._id),
        rendezVousId: this.rendezVousId,
        patientId: this.patientId,
        medecinId: this.medecinId,
        statut: this.statut,
        dateFin: this.dateFin,
    };
};

module.exports = mongoose.model("Consultation", consultationSchema);