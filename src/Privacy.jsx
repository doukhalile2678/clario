import { Link } from 'react-router-dom'
import Logo from './Logo.jsx'
import usePageTitle from './pageTitle.js'

// Adresse de contact pour les demandes d'accès ou de suppression
const CONTACT_EMAIL = 'mba.clario.ai@gmail.com'
const UPDATED = '15 décembre 2026'

/** /confidentialite : ce que Clario enregistre réellement, et comment le faire effacer. */
export default function PrivacyPage() {
  usePageTitle('Confidentialité')
  const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>

  return (
    <div className="pg">
      <header className="pg-top">
        <Logo size="sm" />
        <Link className="pg-back" to="/">← Accueil</Link>
      </header>

      <main className="legal">
      <article className="legal-body">
        <h1>Confidentialité</h1>
        <p className="legal-lead">
          Clario AI aide un·e enseignant·e à savoir, pendant le cours, ce que la salle n’a pas compris.
          Cette page dit simplement quelles données l’appli enregistre, pourquoi, et comment les faire supprimer.
          Pas de publicité, pas de revente de données, pas d’outil de mesure d’audience.
        </p>

        <section>
          <h2>Étudiants : vous restez anonymes</h2>
          <ul>
            <li>Aucun nom, aucune adresse e-mail, aucun mot de passe ne vous est demandé.</li>
            <li>
              En rejoignant une salle, votre navigateur reçoit un <strong>identifiant anonyme technique</strong> (une
              suite de caractères créée par Supabase, gardée sur votre appareil). Il sert à retrouver « Mes questions »,
              à n’autoriser qu’une réaction par question et à limiter les abus (envois trop rapides).
            </li>
            <li>Ni le prof ni les autres étudiants ne peuvent savoir qui a écrit une question.</li>
            <li>N’écrivez pas d’informations personnelles (nom, téléphone…) dans vos questions.</li>
          </ul>
        </section>

        <section>
          <h2>Ce qui est enregistré pendant une séance</h2>
          <ul>
            <li>Les salles que vous avez rejointes, avec la date.</li>
            <li>Vos <strong>questions</strong> (texte et heure d’envoi).</li>
            <li>Vos <strong>réactions</strong> aux questions (par exemple 👍 « Moi aussi » ou 🤯 « Pas compris »).</li>
            <li>
              Vos signaux <strong>« Je suis perdu »</strong>, avec l’heure. Ils ne comptent dans la jauge que pendant
              2 minutes, mais restent enregistrés avec la séance.
            </li>
            <li>
              La <strong>présence</strong> (« 28 étudiants connectés ») est calculée en direct pendant la séance et
              n’est pas enregistrée.
            </li>
            <li>Les thèmes produits par l’analyse IA (titre, résumé, questions concernées).</li>
            <li>
              Pendant une <strong>pause</strong>, aucune question, aucune réaction et aucun signal « Je suis perdu »
              n’est accepté. À la reprise, les signaux d’avant la pause ne comptent plus dans la jauge.
            </li>
            <li>
              Sur votre appareil seulement : votre session, la liste des salles rejointes et votre choix d’apparence
              (clair, sombre ou auto). Aucun cookie publicitaire.
            </li>
          </ul>
        </section>

        <section>
          <h2>Enseignants</h2>
          <ul>
            <li>
              <strong>Connexion avec Google</strong> : Google nous transmet votre <strong>nom</strong>, votre
              <strong> adresse e-mail</strong> et votre <strong>photo de profil</strong>. Le nom sert à vous saluer
              dans l’appli ; l’adresse e-mail sert à identifier votre compte (nous ne vous envoyons pas d’e-mails) ;
              la photo est enregistrée avec votre profil mais Clario ne l’affiche pas. Clario n’a accès ni à votre
              boîte mail, ni à vos contacts, ni à vos fichiers.
            </li>
            <li>
              <strong>Nom affiché</strong> : dans « Mon compte », vous pouvez choisir le nom que Clario affiche à la
              place de celui de Google. Il est enregistré avec votre compte, à part, pour que Google ne le remplace pas
              à la connexion suivante. Les étudiants ne le voient pas.
            </li>
            <li>
              <strong>Essai sans compte</strong> : vous recevez un identifiant anonyme, comme un étudiant. Si vous
              enregistrez ensuite votre salle avec un compte Google déjà utilisé sur Clario, un code à usage unique
              valable 30 minutes permet de la rattacher ; seule son empreinte est enregistrée.
            </li>
            <li>
              Une salle d’essai reste active 3 heures à partir de sa première séance, puis passe en lecture seule.
              Une pause ne prolonge pas ces 3 heures.
            </li>
            <li>
              Pour limiter les abus, la création d’un essai enregistre une <strong>empreinte de votre adresse IP</strong>{' '}
              (calculée avec une clé secrète : jamais l’adresse elle-même), effacée au bout de 48 heures.
            </li>
            <li>
              Pour chaque salle : son nom, son code, les heures de début et de fin des séances, et l’heure de la pause
              en cours ou de la dernière reprise.
            </li>
            <li>
              Sur votre appareil seulement : votre session, votre choix d’apparence et les réglages du son (activé,
              volume).
            </li>
          </ul>
        </section>

        <section>
          <h2>Modération des messages</h2>
          <ul>
            <li>
              Chaque question est vérifiée automatiquement, avant d’être affichée, à partir d’une liste de mots
              interdits. Une question refusée est gardée avec son statut et le mot trouvé, pour qu’elle ne
              s’affiche jamais sur l’écran du prof.
            </li>
            <li>
              Après 3 refus dans la même séance, l’appareil est bloqué pour cette séance uniquement : ses messages
              ne sont plus visibles que par lui.
            </li>
            <li>
              Pendant une analyse, l’IA peut aussi signaler un message insultant : il est retiré de l’écran du
              prof, qui ne voit qu’un compteur de messages retirés.
            </li>
          </ul>
        </section>

        <section>
          <h2>Analyse par l’IA (Groq)</h2>
          <p>
            Quand le prof clique sur « Analyser avec l’IA », le <strong>texte des questions</strong> de la séance est envoyé à
            Groq, un service d’IA, pour les regrouper par thème. Seuls les textes sont envoyés, numérotés
            (Q1, Q2…) et coupés s’ils sont longs : aucun identifiant, aucun nom, aucune adresse e-mail, aucun code de salle.
          </p>
          <p>
            Chaque analyse est notée dans un journal (date, salle, nombre de questions, quantité de texte traitée),
            sans le texte des questions, pour appliquer les limites d’utilisation. Seul le prof de la salle y a accès.
            Ces lignes sont effacées automatiquement après 90 jours.
          </p>
          <p>
            Si vous supprimez votre compte, ces lignes sont gardées pour que les limites du jour restent justes. Elles
            ne contiennent ni nom, ni adresse e-mail, ni texte, et ne sont plus reliées à aucune salle : il n’y reste
            que l’identifiant technique du compte supprimé, la date et les nombres.
          </p>
        </section>

        <section>
          <h2>Hébergement et services utilisés</h2>
          <ul>
            <li><strong>Supabase</strong> : base de données, comptes, temps réel et fonction d’analyse.</li>
            <li><strong>Vercel</strong> : hébergement du site.</li>
            <li><strong>Google</strong> : connexion des enseignants.</li>
            <li><strong>Groq</strong> : analyse des questions par l’IA.</li>
          </ul>
          <p>
            Comme pour tout site, ces hébergeurs gardent des journaux techniques (adresse IP, date) pour la
            sécurité. Chacun applique sa propre politique de confidentialité.
          </p>
        </section>

        <section>
          <h2>Durée de conservation</h2>
          <ul>
            <li>
              Questions, réactions, signaux, thèmes et séances sont gardés <strong>tant que la salle existe</strong>.
              Le prof peut supprimer une salle à tout moment : tout son contenu est alors effacé définitivement.
            </li>
            <li>
              Le compte d’un enseignant est gardé jusqu’à ce qu’il le supprime lui-même (« Mon compte », puis
              « Supprimer mon compte ») ou nous demande de le faire.
            </li>
            <li>
              Le journal des analyses de l’IA (ni nom, ni adresse e-mail, ni texte) est gardé 90 jours, puis effacé
              automatiquement, pour tous les comptes, même si la salle ou le compte a été supprimé entre-temps.
            </li>
            <li>
              En essai sans compte, une salle qui n’a pas été enregistrée avec Google est <strong>supprimée
              automatiquement 7 jours après la fin de l’essai</strong> (ou 7 jours après sa création si aucune séance
              n’a été démarrée), avec tout son contenu. Si vous quittez l’essai avant, elle ne vous est plus
              accessible.
            </li>
            <li>
              Quelques journaux anti-abus (codes de salle erronés, envois trop rapides, analyses IA) ne contiennent
              qu’un identifiant anonyme et une heure, jamais de texte. Les empreintes d’adresse IP sont effacées
              après 48 heures.
            </li>
          </ul>
        </section>

        <section>
          <h2>Accès et suppression de vos données</h2>
          <p>Écrivez à {mail}.</p>
          <ul>
            <li>
              <strong>Enseignant</strong> : dans « Mon compte », « Supprimer mon compte » efface aussitôt et
              définitivement votre compte (nom, adresse e-mail, photo), toutes vos salles et leur contenu (séances,
              questions, réactions, signaux, thèmes), ainsi que les journaux anti-abus liés à votre compte, sauf le
              journal des analyses de l’IA, gardé sans nom ni e-mail (voir « Analyse par l’IA »). Vous pouvez aussi
              nous écrire depuis l’adresse de votre compte Google : nous ferons la même suppression.
            </li>
            <li>
              <strong>Étudiant</strong> : comme nous ne savons pas qui vous êtes, indiquez le code de la salle, la
              date et le texte de vos questions pour que nous puissions les retrouver et les effacer.
            </li>
          </ul>
        </section>

        <p className="legal-date">Dernière mise à jour : {UPDATED}</p>
      </article>
      </main>
    </div>
  )
}
