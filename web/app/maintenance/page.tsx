import { LogoIcon } from '@/components/yt/Logo';

export default function MaintenancePage() {
    return (
        <div className="grid min-h-dvh place-items-center bg-bg p-6 text-center">
            <div className="max-w-md">
                <LogoIcon size={88} className="mx-auto shadow-float" />
                <h1 className="display mt-6 text-3xl font-extrabold">Quick pit stop</h1>
                <p className="mt-2 text-ink-2">Yellow Tag is down for a short maintenance break. We&apos;ll be back before your auto arrives.</p>
            </div>
        </div>
    );
}
