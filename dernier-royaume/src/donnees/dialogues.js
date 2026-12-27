// Dialogues, en données pures. si : conditions (drapeau, !drapeau, objet:nom, deniers:n). e : effets. va : suite.
const RIEN = { t: 'Au revoir.', fin: true };
export const DIALOGUES = {
  renaud: {
    entree: [
      [['matin', 'perrin_libre'], 'm_libre'], [['matin', 'bourse_garde'], 'm_garde'], [['matin', 'bourse_mensonge'], 'm_mensonge'], [['matin', 'bourse_perrin'], 'm_perrin'], [['matin', 'bourse_gardee'], 'm_gardee'], [['matin'], 'm_ignoree'],
      [['renaud_vu'], 'encore'], [[], 'halte'] ],
    noeuds: {
      halte: { t: ['Halte. Personne ne passe ce pont sans que je voie son visage.', 'Cette sacoche… Vous êtes un messager d’Arvenne. Je croyais la route coupée.'], choix: [{ t: 'Elle l’est. Je suis le dernier à être passé.', va: 'tombee' }, { t: 'Où suis-je ?', va: 'ou' }] },
      ou: { t: ['À Valombre. Le dernier village avant le château.', 'Derrière vous, il n’y a plus de royaume. Devant, il en reste un.'], choix: [{ t: 'Arvenne est tombée. Je suis le dernier à être passé.', va: 'tombee' }] },
      tombee: { t: ['Alors c’est vrai.', 'La route du château est fermée jusqu’à nouvel ordre. Trouvez-vous un toit avant la nuit. L’auberge est sur la place, demandez Maud.'], e: [['drapeau', 'renaud_vu'], ['objectif', 'auberge']], choix: [{ t: 'Merci.', fin: true }, { t: 'Pourquoi fermer la route ?', va: 'route' }] },
      route: { t: ['Parce que la prochaine armée qui l’empruntera ne sera pas la nôtre.'], choix: [{ t: 'Je vais voir Maud.', fin: true }] },
      encore: { t: ['Vous êtes encore debout. C’est bon signe, par les temps qui courent.'], choix: [{ si: ['objet:bourse'], t: 'J’ai trouvé la bourse du collecteur.', va: 'bourse' }, { si: ['avis_lu', '!objet:bourse', '!bourse_reglee'], t: 'Et cette bourse volée, sur le panneau ?', va: 'avis' }, { t: 'Que surveillez-vous ?', va: 'route' }, RIEN] },
      avis: { t: ['Huit deniers, l’impôt de deux rues. Disparus il y a trois nuits.', 'Quelqu’un d’ici l’a prise. Je préférerais que ce soit un étranger.'], choix: [{ t: 'Je garderai l’œil ouvert.', fin: true }] },
      bourse: { t: ['Le sceau est intact. Où l’avez-vous trouvée ?'], choix: [{ t: 'Dans la grange. Perrin savait qu’elle y était.', va: 'denonce' }, { t: 'Dans le fossé, près du pont.', va: 'mensonge' }, { t: 'Je préfère la garder encore un peu.', va: 'garder' }] },
      denonce: { t: ['Perrin.', 'Il a deux enfants. La loi n’en a pas. J’irai le chercher cette nuit.'], e: [['retire', 'bourse'], ['drapeau', 'bourse_garde'], ['drapeau', 'bourse_reglee'], ['drapeau', 'perrin_au_poste']], choix: [{ t: 'Faites ce que vous devez.', fin: true }] },
      mensonge: { t: ['Dans le fossé.', 'Le compte est bon et le sceau est entier. Je n’ai pas besoin d’en savoir davantage.'], e: [['retire', 'bourse'], ['drapeau', 'bourse_mensonge'], ['drapeau', 'bourse_reglee']], choix: [{ t: 'Bonne garde.', fin: true }] },
      garder: { t: ['Drôle de réponse. Je ne bouge pas d’ici.'], choix: [{ t: 'Au revoir.', fin: true }] },
      m_garde: { t: ['Perrin a passé la nuit au poste. Il remboursera en travaillant aux remparts.', 'C’est mieux que la corde. Dites-vous ça, si vous dormez mal.'], choix: [{ t: 'Et ses enfants ?', va: 'enfants' }, RIEN] },
      enfants: { t: ['Maud les a pris à l’auberge. Elle ne vous regardera plus pareil.'], choix: [RIEN] },
      m_mensonge: { t: ['Le collecteur a son argent. Personne ne pose de question.', 'Je vous conseille d’en faire autant.'], choix: [RIEN] },
      m_perrin: { t: ['La bourse n’a pas reparu. Le roi va envoyer quelqu’un, et ce quelqu’un ne sera pas aimable.', 'Si vous entendez quoi que ce soit, c’est à moi que vous le dites.'], choix: [{ t: 'Je n’ai rien entendu.', va: 'm_perrin2' }, RIEN] },
      m_perrin2: { t: ['Non. Bien sûr que non.'], choix: [RIEN] },
      m_gardee: { t: ['Le coffre de la grange était vide. Perrin travaillait là, il avait besoin d’argent, il n’a pas su répondre.', 'Il est au poste. Affaire réglée.'], choix: [{ si: ['deniers:8'], t: 'Voici les huit deniers. C’est moi qui les avais.', va: 'avoue' }, { t: 'Si vous le dites.', fin: true }] },
      avoue: { t: ['…', 'Vous avez de la chance que le roi manque de messagers. Perrin, rentre chez toi.'], e: [['deniers', -8], ['drapeau', 'perrin_libre'], ['enleve', 'perrin_au_poste']], choix: [{ t: 'Je comprends.', fin: true }] },
      m_libre: { t: ['Vous avez rendu l’argent. J’oublierai le reste. Une fois.'], choix: [RIEN] },
      m_ignoree: { t: ['Perrin est parti avant l’aube, avec ses deux petits. Le coffre de la grange est grand ouvert.', 'Vous n’auriez rien remarqué, là-bas ?'], choix: [{ t: 'Non. Rien.', va: 'm_perrin2' }, RIEN] },
    } },
  maud: {
    entree: [
      [['matin', 'bourse_garde'], 'm_garde'], [['matin', 'perrin_au_poste'], 'm_gardee'], [['matin', 'perrin_parti'], 'm_ignoree'], [['matin'], 'm_doux'],
      [['farine_rendue'], 'apres'], [['service_accepte', 'objet:farine'], 'farine'], [['service_accepte'], 'attente'], [[], 'accueil'] ],
    noeuds: {
      accueil: { t: ['Fermez la porte, la chaleur coûte cher.', 'Un messager d’Arvenne ! On n’en voyait plus. Qu’est-ce qu’il vous faut ?'], choix: [{ t: 'Un lit pour la nuit.', va: 'lit' }, { t: 'Des nouvelles du château.', va: 'chateau' }] },
      chateau: { t: ['Vous devriez en avoir plus que moi, c’est votre métier.', 'La route est fermée depuis six jours. On voit les tours, le matin. Tant qu’elles sont debout, on ouvre l’auberge.'], choix: [{ t: 'Il me faudrait un lit.', va: 'lit' }] },
      lit: { t: ['Les chambres sont pleines de gens qui fuient. Mais la maison bleue est vide, de l’autre côté de la place.', 'Rapportez-moi un sac de farine de la grange, et la clé est à vous.'], e: [['drapeau', 'service_accepte'], ['objectif', 'clef']], choix: [{ t: 'Entendu. Où est la grange ?', va: 'ou' }, { t: 'Qui vivait dans la maison bleue ?', va: 'frere' }] },
      ou: { t: ['Au nord, tout droit après la forge. Elle est fermée : c’est Aldric, le forgeron, qui garde la clé.'], choix: [{ t: 'J’y vais.', fin: true }, { t: 'Qui vivait dans la maison bleue ?', va: 'frere' }] },
      frere: { t: ['Mon frère. Il est parti avec l’armée du roi, à l’automne.', 'La clé de la grange est à la forge, chez Aldric. Et prenez soin du lit.'], choix: [{ t: 'J’en prendrai soin.', fin: true }] },
      attente: { t: ['Toujours pas de farine ? Demain, il n’y aura pas de pain, et c’est à vous qu’on le reprochera.'], choix: [{ t: 'Où est la grange, déjà ?', va: 'ou' }, { t: 'J’y retourne.', fin: true }] },
      farine: { t: ['Posez-la là. Voilà de quoi tenir la semaine.', 'Tenez, la clé. Et une miche, vous avez l’air d’en avoir besoin.'], e: [['retire', 'farine'], ['donne', 'clef_maison'], ['donne', 'pain'], ['drapeau', 'farine_rendue'], ['objectif', 'dormir']], choix: [{ si: ['objet:bourse'], t: 'Connaissez-vous bien Perrin ?', va: 'perrin' }, { t: 'Merci, Maud.', fin: true }] },
      perrin: { t: ['Il travaillait au moulin. Le moulin tourne toujours, mais il n’y a plus de grain à moudre.', 'Sa femme est morte au printemps. Pourquoi cette question ?'], choix: [{ t: 'Pour rien.', fin: true }] },
      apres: { t: ['La maison bleue est au sud de la place. Fermez bien votre porte, cette nuit.'], choix: [{ si: ['objet:bourse'], t: 'Connaissez-vous bien Perrin ?', va: 'perrin' }, { t: 'Bonne nuit.', fin: true }] },
      m_garde: { t: ['Les petits de Perrin dorment dans mon grenier. Je suppose que vous avez fait ce qui est juste.', 'Ne me demandez pas de vous en remercier.'], choix: [RIEN] },
      m_gardee: { t: ['Ils ont emmené Perrin cette nuit. Il jurait qu’il n’avait plus l’argent.', 'Le plus triste, c’est que je l’ai cru.'], choix: [{ t: 'Renaud a peut-être fait une erreur.', va: 'erreur' }, RIEN] },
      erreur: { t: ['Alors quelqu’un devrait le lui dire.'], choix: [RIEN] },
      m_ignoree: { t: ['La maison de Perrin est vide. Même les écuelles sont restées sur la table.', 'On ne part pas comme ça sans une bonne raison.'], choix: [RIEN] },
      m_doux: { t: ['Bien dormi ? Le pain est au four, grâce à vous.', 'Perrin est passé ce matin. Il souriait. Ça ne lui était pas arrivé depuis longtemps.'], choix: [{ t: 'Tant mieux.', fin: true }] },
    } },
  aldric: {
    entree: [ [['matin'], 'matin'], [['clef_excusee'], 'encore'], [['clef_permise'], 'encore'], [['objet:clef_grange'], 'volee'], [['service_accepte'], 'clef'], [[], 'accueil'] ],
    noeuds: {
      accueil: { t: ['Si c’est pour ferrer un cheval, revenez demain.', 'Vous n’avez pas de cheval. C’est encore plus simple.'], choix: [{ t: 'Que forgez-vous ?', va: 'forge' }, RIEN] },
      forge: { t: ['Des pointes de lance. Le mois dernier, c’étaient des socs de charrue.', 'Le fer s’en moque. Moi, moins.'], choix: [RIEN] },
      clef: { t: ['C’est Maud qui vous envoie ? Elle n’a plus de farine, je parie.'], choix: [{ t: 'Il me faut la clé de la grange.', va: 'donne' }, { t: 'Que forgez-vous ?', va: 'forge2' }] },
      forge2: { t: ['Des pointes de lance. Le mois dernier, c’étaient des socs de charrue.'], choix: [{ t: 'Il me faut la clé de la grange.', va: 'donne' }, RIEN] },
      donne: { t: ['Elle pend à un clou, à l’intérieur, à gauche en sortant. Prenez-la.', 'Et merci d’avoir demandé. Tout le monde ne le fait pas.'], e: [['drapeau', 'clef_permise']], choix: [{ t: 'Merci.', fin: true }] },
      volee: { t: ['La clé de la grange a quitté son clou. Toute seule, j’imagine.'], choix: [{ t: 'Maud m’envoie chercher de la farine.', va: 'excuse' }, { t: 'Quelle clé ?', va: 'nie' }] },
      excuse: { t: ['Il suffisait de le dire. Ici, on demande.'], e: [['drapeau', 'clef_excusee']], choix: [{ t: 'Je m’en souviendrai.', fin: true }] },
      nie: { t: ['Celle qui dépasse de votre sacoche.', 'Gardez-la, puisque Maud en a besoin. Mais je vous ai à l’œil.'], e: [['drapeau', 'clef_excusee'], ['drapeau', 'aldric_mefiant']], choix: [{ t: '…', fin: true }] },
      encore: { t: ['Le fer refroidit pendant qu’on parle.'], choix: [{ si: ['objet:bourse'], t: 'Que savez-vous de Perrin ?', va: 'perrin' }, { t: 'Que forgez-vous ?', va: 'forge' }, RIEN] },
      perrin: { t: ['Qu’il m’a demandé du travail trois fois, et que je n’en avais pas.', 'Ça ne fait pas un voleur. Ça fait un homme qui a faim.'], choix: [RIEN] },
      matin: { t: ['Déjà levé ? Le roi demande deux cents pointes avant la lune. J’en ai soixante.'], choix: [{ si: ['aldric_mefiant'], t: 'Pour la clé, hier…', va: 'pardon' }, { t: 'Vous y arriverez ?', va: 'cent' }, RIEN] },
      pardon: { t: ['Je n’ai pas oublié. Mais vous le dites en face, c’est déjà ça.'], e: [['enleve', 'aldric_mefiant']], choix: [RIEN] },
      cent: { t: ['Non. Mais il vaut mieux cent lances que zéro.'], choix: [RIEN] },
    } },
  perrin: {
    entree: [
      [['matin', 'perrin_libre'], 'm_libre'], [['matin', 'bourse_garde'], 'm_garde'], [['matin', 'bourse_gardee'], 'm_gardee'], [['matin', 'bourse_perrin'], 'm_perrin'], [['matin', 'bourse_mensonge'], 'm_mensonge'],
      [['bourse_perrin'], 'merci'], [['bourse_garde'], 'trahi'], [['bourse_mensonge'], 'doute'], [['objet:bourse'], 'bourse'], [['service_accepte', '!farine_rendue'], 'grange'], [[], 'accueil'] ],
    noeuds: {
      accueil: { t: ['Belle soirée. Enfin, une soirée.'], choix: [{ t: 'Vous avez l’air inquiet.', va: 'inquiet' }, RIEN] },
      inquiet: { t: ['Inquiet ? Moi ? Montrez-moi quelqu’un qui ne l’est pas.'], choix: [RIEN] },
      grange: { t: ['Vous allez à la grange ?', 'Prenez votre farine et ressortez. Le coffre du fond, il est vide. Pas la peine de l’ouvrir.'], e: [['drapeau', 'perrin_averti']], choix: [{ t: 'Pourquoi me dire ça ?', va: 'rien' }, { t: 'Très bien.', fin: true }] },
      rien: { t: ['Pour rien. Pour vous éviter une écharde.'], choix: [RIEN] },
      bourse: { t: ['Vous l’avez ouvert.', 'Huit deniers. C’est ce qu’ils ont pris chez moi, au printemps. J’ai deux petits, et l’hiver arrive.'], choix: [{ t: 'Gardez-la. Je n’ai rien vu.', va: 'donner' }, { t: 'Cet argent n’est pas à vous. Je le porte à Renaud.', va: 'prevenu' }, { t: 'Je n’ai encore rien décidé.', va: 'attends' }] },
      donner: { t: ['Vous…', 'Je ne sais pas comment on remercie pour ça. Je trouverai.'], e: [['retire', 'bourse'], ['drapeau', 'bourse_perrin'], ['drapeau', 'bourse_reglee']], choix: [{ t: 'Prenez soin d’eux.', fin: true }] },
      prevenu: { t: ['Alors faites-le vite. Que je n’aie pas à attendre.'], choix: [{ t: '…', fin: true }] },
      attends: { t: ['Moi, je n’ai pas dormi depuis trois nuits. Décidez pour nous deux.'], choix: [{ t: '…', fin: true }] },
      merci: { t: ['Les petits auront du pain cet hiver. Je n’oublierai pas.'], choix: [RIEN] },
      trahi: { t: ['Renaud m’a regardé, de loin. Il sait. Vous le lui avez dit.', 'Laissez-moi au moins la soirée.'], choix: [{ t: '…', fin: true }] },
      doute: { t: ['Renaud a la bourse, et il ne m’a rien dit. Je ne comprends pas.'], choix: [{ t: 'Elle était dans un fossé, paraît-il.', va: 'fosse' }, RIEN] },
      fosse: { t: ['Dans un fossé.', 'Merci. Pour le fossé.'], choix: [RIEN] },
      m_garde: { t: ['Deux mois aux remparts. Maud garde mes petits.', 'Vous avez dit la vérité. Je n’arrive même pas à vous en vouloir.'], choix: [{ t: '…', fin: true }] },
      m_gardee: { t: ['Je l’avais prise, c’est vrai. Mais quand j’ai rouvert le coffre, il était vide.', 'Qui va croire une histoire pareille ?'], choix: [{ t: 'Personne, sans doute.', fin: true }, { t: 'Je vais parler à Renaud.', fin: true }] },
      m_libre: { t: ['Renaud m’a laissé partir. Il a dit que l’argent était revenu tout seul.', 'L’argent ne revient jamais tout seul.'], choix: [RIEN] },
      m_perrin: { t: ['J’ai posé quelque chose devant votre porte. Ce n’est pas grand-chose. C’est ce qu’on a.'], choix: [RIEN] },
      m_mensonge: { t: ['Renaud m’a salué ce matin, comme avant. Vous m’avez sauvé la peau.', 'Reste l’hiver. Celui-là, on ne lui ment pas.'], choix: [RIEN] },
    } },
};
export const INTRO = ['Onze royaumes se partageaient la terre. Dix ont brûlé.', 'Vous portiez les dépêches du roi d’Arvenne. Il n’y a plus de roi en Arvenne.', 'Au bout de la route, il reste un pont, un village, et le dernier royaume encore debout.'];
export const AVIS = ['AVIS DU ROI. Une bourse de huit deniers, produit de l’impôt, a été dérobée au collecteur.', 'Qui la rapportera au garde du pont aura la reconnaissance de la Couronne. Qui la gardera répondra de son silence.'];
export const LENDEMAIN = {
  bourse_garde: 'Cette nuit, Renaud est venu chercher Perrin. Vous avez entendu une porte, puis des enfants.',
  bourse_mensonge: 'Cette nuit, il ne s’est rien passé. À Valombre, c’est une bonne nouvelle.',
  bourse_perrin: 'Cette nuit, quelqu’un a marché jusqu’à votre porte, puis est reparti sans frapper.',
  bourse_gardee: 'Cette nuit, on a frappé chez Perrin. Vous aviez huit deniers sous l’oreiller.',
  bourse_ignoree: 'Cette nuit, une charrette a quitté le village sans lanterne.',
};
