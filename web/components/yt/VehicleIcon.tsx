import { CarTaxiFront, Bike, Car } from 'lucide-react';

// Car / auto / bike glyphs. The auto-rickshaw comes from the iOS asset,
// drawn as a mask so it takes the text colour like the lucide icons.
export default function VehicleIcon({ type, className = 'h-6 w-6' }: { type: string; className?: string }) {
    if (type === 'AUTO') {
        return (
            <span
                aria-hidden
                className={`inline-block bg-current ${className}`}
                style={{ WebkitMask: 'url(/auto.png) center / contain no-repeat', mask: 'url(/auto.png) center / contain no-repeat' }}
            />
        );
    }
    if (type === 'BIKE') return <Bike className={className} aria-hidden />;
    if (type === 'TAXI' || type === 'CAB') return <CarTaxiFront className={className} aria-hidden />;
    return <Car className={className} aria-hidden />;
}
