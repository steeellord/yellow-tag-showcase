import LegalPage from '@/components/yt/LegalPage';

export const metadata = { title: 'Privacy Policy' };

export default function Privacy() {
    return (
        <LegalPage title="Privacy Policy" updated="November 2026">
            <section>
                <h2>What we collect</h2>
                <ul>
                    <li><strong>Account:</strong> your name, email and profile photo from your sign-in provider (Clerk / Google).</li>
                    <li><strong>Profile:</strong> course, year, gender, phone number and avatar — only what you choose to add.</li>
                    <li><strong>Rides:</strong> routes, times, seats, prices, requests and the ride group chat messages.</li>
                    <li><strong>Safety:</strong> reports you send and, if you press emergency in the Safety Center, an optional location.</li>
                </ul>
            </section>
            <section>
                <h2>Who sees what</h2>
                <ul>
                    <li>Everyone can see open rides: route, time, price, seats and the host&apos;s name, avatar and trust score.</li>
                    <li>Only the host and approved riders see the host&apos;s phone number, the number plate and the boarding OTPs.</li>
                    <li>Ride chats are visible only to the host and approved riders, and are deleted one day after the ride.</li>
                    <li>Reports are private; the reported person is never told who reported them.</li>
                </ul>
            </section>
            <section>
                <h2>What we don&apos;t do</h2>
                <p>We don&apos;t sell your data, show ads, or track you across other sites. Maps and routes are loaded from OpenStreetMap, CARTO and OSRM; those services see your IP address when tiles load.</p>
            </section>
            <section>
                <h2>On this browser</h2>
                <p>Your theme, sound setting, blocked list and usual vehicle details are saved in this browser&apos;s local storage so the site remembers them. Clearing site data removes them.</p>
            </section>
            <section>
                <h2>Security</h2>
                <p>All traffic is encrypted (HTTPS with HSTS). The database is locked down with row-level security, every API checks who you are on the server, and admin tools are limited to the Yellow Tag team.</p>
            </section>
            <section>
                <h2>Your choices</h2>
                <p>Edit your profile any time, block people, and delete your account from your profile page. Deletion permanently removes your data.</p>
            </section>
        </LegalPage>
    );
}
