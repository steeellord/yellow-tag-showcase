import LegalPage from '@/components/yt/LegalPage';

export const metadata = { title: 'Terms of Service' };

export default function Terms() {
    return (
        <LegalPage title="Terms of Service" updated="November 2026">
            <section>
                <h2>1. What Yellow Tag is</h2>
                <p>Yellow Tag helps VIT Vellore students find others travelling the same way so they can share a taxi, auto, cab or bike and split the cost. By using the website or the iPhone app you agree to these terms.</p>
            </section>
            <section>
                <h2>2. Who can use it</h2>
                <p>You must be a current student, faculty or staff member and sign in with an account you control. Keep your profile accurate — your name, gender and course are shown to people you ride with.</p>
            </section>
            <section>
                <h2>3. We only connect people</h2>
                <p>Yellow Tag does not own vehicles, employ drivers or take payments. Hosts and riders arrange the trip themselves and travel at their own risk. We are not liable for delays, cancellations, damage, loss or injury during a ride.</p>
            </section>
            <section>
                <h2>4. Fares</h2>
                <p>The host enters the total trip cost and the app shows an equal split between everyone in the ride. The split updates as people join or leave. Settle the fare directly with each other; never pay anyone in advance through a link.</p>
            </section>
            <section>
                <h2>5. Behaviour</h2>
                <ul>
                    <li>Be on time, respect the pickup point, and tell the group in the ride chat if plans change.</li>
                    <li>No harassment, hate speech, threats, spam or commercial driving for profit.</li>
                    <li>Use the boarding OTP so both sides know it&apos;s the right ride.</li>
                </ul>
                <p className="mt-2">We can remove rides, limit features or ban accounts that break these rules or put others at risk.</p>
            </section>
            <section>
                <h2>6. Limits that keep the board clean</h2>
                <p>To prevent spam we cap how many rides, requests, messages and reports an account can send in a period. Ride group chats close one day after the ride.</p>
            </section>
            <section>
                <h2>7. Your account</h2>
                <p>You can delete your account at any time from your profile. Deleting removes your profile, rides, requests and messages.</p>
            </section>
            <section>
                <h2>8. Changes</h2>
                <p>We may update these terms. If the change is significant we&apos;ll show a notice in the app. Questions: write to the Yellow Tag team from the Safety Center.</p>
            </section>
        </LegalPage>
    );
}
