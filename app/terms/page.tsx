import type { Metadata } from 'next';
import LegalPage from '@/app/component/LegalPage';

export const metadata: Metadata = { title: 'Terms of use · ScholarGrid' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="8 December 2026">
      <section>
        <h2>What ScholarGrid is</h2>
        <p>ScholarGrid helps students and guardians in Dhaka find home tutors, and helps tutors find tuition. We provide the meeting place: requests, matching, chat, agreed terms, class check-in and a fee record. We are not an agency or employer, we do not take part in the tuition, and no money passes through ScholarGrid.</p>
      </section>
      <section>
        <h2>Your account</h2>
        <ul>
          <li>Give your real name and correct details. One person, one account.</li>
          <li>Keep your password private. You are responsible for what is done with your account.</li>
          <li>You can delete your account at any time from your profile.</li>
        </ul>
      </section>
      <section>
        <h2>Behaving well</h2>
        <ul>
          <li>No harassment, threats, hateful or sexual messages.</li>
          <li>No fake profiles, fake documents or false reviews.</li>
          <li>No asking for money, deposits or &ldquo;registration fees&rdquo; before tuition starts.</li>
          <li>Do not share another person&rsquo;s phone number or location outside the app.</li>
        </ul>
        <p>You can report or block anyone. Admins may hide content and suspend accounts that break these rules.</p>
      </section>
      <section>
        <h2>Agreements, classes and fees</h2>
        <p>Terms you agree in the app (fee, days, time) are a record between the student and the tutor. The fee record shows what each of you marked; ScholarGrid does not collect, hold or guarantee payments, and is not a party to the agreement.</p>
      </section>
      <section>
        <h2>Safety</h2>
        <p>Verification means an admin looked at a document a tutor uploaded; it is not a background check. Meet safely, keep a guardian informed, and use the SOS button if you feel unsafe. In an emergency, call 999.</p>
      </section>
      <section>
        <h2>Changes</h2>
        <p>We may update these terms as the service grows. If the change is important we will tell you in the app.</p>
      </section>
    </LegalPage>
  );
}
