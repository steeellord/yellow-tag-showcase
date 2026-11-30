import Link from 'next/link';
import { CalendarDays, CarFront, IndianRupee, MapPinned, MessagesSquare, ShieldCheck, Ticket, UserPlus } from 'lucide-react';
import { LogoIcon } from '@/components/yt/Logo';

export const metadata = { title: 'About' };

const STEPS = [
    { icon: MapPinned, title: 'Find a ride on the map', text: 'Every open ride is drawn on the real road it takes. Filter by day and time of day, or search where you are going.' },
    { icon: UserPlus, title: 'Request a seat', text: 'Pick how many seats you need. The host gets a notification and approves you.' },
    { icon: Ticket, title: 'Get your OTP', text: 'Once approved you get a 4-digit boarding OTP to show the host at pickup.' },
    { icon: MessagesSquare, title: 'Chat with your group', text: 'A ride chat opens for the host and approved riders, with automatic notices when someone joins or leaves.' },
    { icon: IndianRupee, title: 'Split the fare', text: 'The total is split equally between everyone in the ride and updates live as people join or leave.' },
    { icon: CarFront, title: 'Or host your own', text: 'Post a ride in four quick steps. We suggest a fair total for the distance and vehicle.' },
];

export default function About() {
    return (
        <div className="mx-auto w-full max-w-[1000px] px-5 pb-16 pt-8 lg:px-10 lg:pt-14">
            <section className="relative overflow-hidden rounded-[32px] bg-[#FFC800] p-8 text-[#141417] sm:p-12">
                <div className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-white/30 blur-3xl" aria-hidden />
                <div className="absolute bottom-0 left-0 right-0 h-2.5 [background-image:repeating-linear-gradient(90deg,#141417_0_24px,transparent_24px_48px)]" aria-hidden />
                <LogoIcon size={72} className="relative shadow-float" />
                <h1 className="display relative mt-6 text-[2.6rem] font-extrabold leading-[1.05] sm:text-[3.4rem]">Share the ride.<br />Split the fare.</h1>
                <p className="relative mt-4 max-w-xl text-lg font-medium opacity-80">Yellow Tag is the ride board for VIT Vellore students — the airport run at 4 AM, the Katpadi drop before a long weekend, the trip home for the holidays.</p>
                <div className="relative mt-7 flex flex-wrap gap-2">
                    <Link href="/rides" className="btn btn-lg bg-[#141417] text-[#FFC800] hover:opacity-90">Open the map</Link>
                    <Link href="/create" className="btn btn-lg bg-white/60 text-[#141417] hover:bg-white/80">Post a ride</Link>
                </div>
            </section>

            <h2 className="display mt-14 text-[1.8rem] font-extrabold">How it works</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {STEPS.map((s, i) => (
                    <div key={s.title} className="card p-5">
                        <div className="flex items-center gap-3">
                            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-wash text-brand"><s.icon className="h-5 w-5" /></span>
                            <span className="num text-sm font-bold text-ink-3">0{i + 1}</span>
                        </div>
                        <h3 className="mt-4 font-bold">{s.title}</h3>
                        <p className="mt-1 text-sm text-ink-2">{s.text}</p>
                    </div>
                ))}
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
                <Link href="/safety" className="card flex items-center gap-4 p-5 hover:shadow-card">
                    <ShieldCheck className="h-8 w-8 text-ok" />
                    <span><span className="block font-bold">Safety Center</span><span className="text-sm text-ink-2">Emergency numbers, sharing your trip and reporting.</span></span>
                </Link>
                <div className="card flex items-center gap-4 p-5">
                    <CalendarDays className="h-8 w-8 text-brand" />
                    <span><span className="block font-bold">Also on iPhone</span><span className="text-sm text-ink-2">Same account, same rides, live notifications.</span></span>
                </div>
            </div>
            <p className="mt-10 text-center text-sm text-ink-3"><Link href="/terms" className="hover:underline">Terms</Link> · <Link href="/privacy" className="hover:underline">Privacy</Link></p>
        </div>
    );
}
