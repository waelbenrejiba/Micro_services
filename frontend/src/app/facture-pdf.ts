import type { Facture } from './factures';

const TEAL = '#00766b', ENCRE = '#0f1a30', GRIS = '#5b6b7f', LIGNE = '#e2e8ee';
const MODES: Record<string, string> = { ESPECES: 'espèces', CARTE: 'carte', CHEQUE: 'chèque', VIREMENT: 'virement' };

// Les polices de base d'un PDF n'ont pas l'espace fine que le format français met dans les nombres
const net = (texte: string) => texte.replace(/[\u202f\u00a0]/g, ' ');
const dinars = (n: number) => net(n.toLocaleString('fr-FR', { minimumFractionDigits: 3 })) + ' DT';
const date = (d: string) => net(new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }));

/** Crée le PDF d'une facture dans le navigateur, puis le télécharge. Les données viennent de GET /factures. */
export async function telechargerPdf(f: Facture) {
  const { jsPDF } = await import('jspdf'); // chargé seulement au premier clic
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const numero = String(f.id).padStart(6, '0');
  const payee = f.statut === 'PAYEE';

  const ecrire = (texte: string, x: number, y: number, taille = 10, couleur = ENCRE, gras = false, aDroite = false) => {
    pdf.setFont('helvetica', gras ? 'bold' : 'normal').setFontSize(taille).setTextColor(couleur);
    pdf.text(texte, x, y, { align: aDroite ? 'right' : 'left' });
  };

  // En-tête
  pdf.setFillColor(TEAL).rect(0, 0, 210, 32, 'F');
  ecrire('Hôpital Microservices (démo)', 20, 15, 15, '#ffffff', true);
  ecrire('Service de facturation', 20, 23, 10, '#ffffff');
  ecrire(`FACTURE N° ${numero}`, 190, 19, 14, '#ffffff', true, true);

  // Informations
  const infos = [
    ['Émise le', date(f.dateEmission)],
    ['Patient', f.patientId],
    ['Médecin', `n° ${f.medecinId}`],
    ['Rendez-vous', `n° ${f.rendezVousId}`],
    ['Consultation', f.consultationId],
  ];
  infos.forEach(([nom, valeur], i) => {
    ecrire(nom, 20, 48 + i * 8, 10, GRIS);
    ecrire(valeur, 55, 48 + i * 8);
  });

  // Tableau : une facture correspond toujours à une seule consultation
  pdf.setFillColor('#f6f8fa').rect(20, 96, 170, 10, 'F');
  ecrire('Désignation', 24, 102.5, 10, GRIS, true);
  ecrire('Montant', 186, 102.5, 10, GRIS, true, true);
  ecrire('Consultation médicale', 24, 114);
  ecrire(dinars(f.montant), 186, 114, 10, ENCRE, false, true);
  pdf.setDrawColor(LIGNE).line(20, 120, 190, 120);
  ecrire('Total', 24, 130, 13, ENCRE, true);
  ecrire(dinars(f.montant), 186, 130, 13, ENCRE, true, true);

  // Statut
  const paiement = f.datePaiement ? `Payée le ${date(f.datePaiement)}` : 'Payée';
  const mode = f.modePaiement ? `, par ${MODES[f.modePaiement] ?? f.modePaiement}` : '';
  ecrire(payee ? paiement + mode : 'Non payée : à régler auprès de la comptabilité', 24, 146, 11, payee ? TEAL : '#93480a', true);

  ecrire('Document de démonstration, projet universitaire. Sans valeur comptable.', 20, 285, 8, GRIS);
  pdf.setProperties({ title: `Facture ${numero}` });
  pdf.save(`facture-${numero}.pdf`);
}
