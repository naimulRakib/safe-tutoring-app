import type { Metadata } from 'next';
import LegalPage from '@/app/component/LegalPage';

export const metadata: Metadata = { title: 'Privacy · ScholarGrid' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="8 December 2026">
      <section>
        <h2>What we keep</h2>
        <ul>
          <li><b>Account:</b> email, name, role (student or tutor), and what you add to your profile (phone, gender, area, school or university, subjects, fees).</li>
          <li><b>Activity:</b> your requests, applications, messages, agreed terms, classes and the fee record you and the other person keep.</li>
          <li><b>Exact location:</b> only if you choose &ldquo;Share my location on the map&rdquo;. You can turn it off at any time, which removes it.</li>
          <li><b>Verification documents</b> a tutor uploads (student ID or certificate).</li>
          <li><b>Emergency contact</b> you add, and your location while an SOS is active.</li>
        </ul>
      </section>
      <section>
        <h2>Who can see what</h2>
        <ul>
          <li>Tutor profiles (name, area, subjects, fees, reviews) are public. Student requests are visible to signed-in tutors, without the student&rsquo;s name or phone.</li>
          <li>Phone numbers are shown only to the other person after an application is accepted.</li>
          <li>Exact locations are never shown to signed-out visitors, and are used only to place pins and measure distances on the map.</li>
          <li>Verification documents are private: only you and admins can open them.</li>
          <li>Your emergency contact and SOS location are seen only by admins, and only during an alert.</li>
          <li>These rules are enforced by the database itself, not just the website.</li>
        </ul>
      </section>
      <section>
        <h2>Where it is stored</h2>
        <p>Data is stored with Supabase (database and files, in Mumbai, India) and the website runs on Vercel. We do not sell your data or show ads.</p>
      </section>
      <section>
        <h2>How long</h2>
        <ul>
          <li>Read notifications are cleared after 90 days.</li>
          <li>When you delete your account, your personal details, location, emergency contact, uploaded documents and messages are wiped and you cannot sign in again. The record of classes held and fees stays for the other person, shown as &ldquo;Deleted user&rdquo;.</li>
        </ul>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>You can edit your profile, stop sharing your location, block people, and delete your account, all from the app.</p>
      </section>
    </LegalPage>
  );
}
