import { getPriceForViewer } from '@/lib/cost';
import { isNonEmptyString, isValidLat, isValidLng, normalizePhone } from '@/lib/validation';

export type ParsedRideInput = {
    origin: string;
    destination: string;
    departureTime: Date;
    seats: number;
    totalTripCost: number;
    price: number;
    vehicleType: string;
    vehicleModel: string | null;
    vehicleNumber: string | null;
    ac: boolean;
    driverName: string | null;
    contactNumber: string | null;
    genderPref: string;
    notes: string | null;
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
};

export type RideInputResult =
    | { ok: true; value: ParsedRideInput }
    | { ok: false; error: string };

// Server-side validation for ride create/update. The per-person price is
// always recomputed here from the dynamic split — total divided across the
// host plus a joining viewer — a client-supplied price is never trusted.
export function parseRideInput(body: Record<string, unknown>): RideInputResult {
    if (!isNonEmptyString(body.origin, 200)) {
        return { ok: false, error: 'Origin is required' };
    }
    if (!isNonEmptyString(body.destination, 200)) {
        return { ok: false, error: 'Destination is required' };
    }
    if (typeof body.departureTime !== 'string' && !(body.departureTime instanceof Date)) {
        return { ok: false, error: 'Departure time is required' };
    }
    const departureTime = new Date(body.departureTime as string);
    if (Number.isNaN(departureTime.getTime())) {
        return { ok: false, error: 'Invalid departure time' };
    }
    if (departureTime.getTime() <= Date.now()) {
        return { ok: false, error: 'Departure time must be in the future' };
    }

    const seats = Number(body.seats);
    if (!Number.isInteger(seats) || seats < 1 || seats > 6) {
        return { ok: false, error: 'Seats must be between 1 and 6' };
    }

    const totalTripCost = body.totalTripCost === undefined || body.totalTripCost === null
        ? 0
        : Number(body.totalTripCost);
    if (!Number.isFinite(totalTripCost) || totalTripCost < 0) {
        return { ok: false, error: 'Total trip cost must be 0 or more' };
    }

    if (!isValidLat(body.originLat) || !isValidLng(body.originLng)) {
        return { ok: false, error: 'Valid origin coordinates are required' };
    }
    if (!isValidLat(body.destLat) || !isValidLng(body.destLng)) {
        return { ok: false, error: 'Valid destination coordinates are required' };
    }

    let contactNumber: string | null = null;
    if (body.contactNumber !== undefined && body.contactNumber !== null && body.contactNumber !== '') {
        contactNumber = normalizePhone(body.contactNumber);
        if (!contactNumber) {
            return { ok: false, error: 'Contact number must be a valid Indian mobile number' };
        }
    }

    const genderPref = body.genderPref === undefined || body.genderPref === null
        ? 'ANY'
        : String(body.genderPref);
    if (genderPref !== 'ANY' && genderPref !== 'SAME_GENDER') {
        return { ok: false, error: 'Gender preference must be ANY or SAME_GENDER' };
    }

    if (body.vehicleType !== undefined && body.vehicleType !== null && !isNonEmptyString(body.vehicleType, 30)) {
        return { ok: false, error: 'Vehicle type must be 1-30 characters' };
    }
    if (body.vehicleModel !== undefined && body.vehicleModel !== null && body.vehicleModel !== '' && !isNonEmptyString(body.vehicleModel, 50)) {
        return { ok: false, error: 'Vehicle model must be 1-50 characters' };
    }
    if (body.vehicleNumber !== undefined && body.vehicleNumber !== null && body.vehicleNumber !== '' && !isNonEmptyString(body.vehicleNumber, 20)) {
        return { ok: false, error: 'Vehicle number must be 1-20 characters' };
    }
    if (body.notes !== undefined && body.notes !== null && body.notes !== '' && !isNonEmptyString(body.notes, 1000)) {
        return { ok: false, error: 'Notes must be under 1000 characters' };
    }
    if (body.driverName !== undefined && body.driverName !== null && body.driverName !== '' && !isNonEmptyString(body.driverName, 100)) {
        return { ok: false, error: 'Driver name must be 1-100 characters' };
    }

    return {
        ok: true,
        value: {
            origin: (body.origin as string).trim(),
            destination: (body.destination as string).trim(),
            departureTime,
            seats,
            totalTripCost,
            price: getPriceForViewer({ seats, seatsTaken: 0, totalTripCost }) ?? 0,
            vehicleType: typeof body.vehicleType === 'string' ? body.vehicleType : 'CAR',
            vehicleModel: typeof body.vehicleModel === 'string' && body.vehicleModel !== '' ? body.vehicleModel : null,
            vehicleNumber: typeof body.vehicleNumber === 'string' && body.vehicleNumber !== '' ? body.vehicleNumber : null,
            ac: body.ac === true,
            driverName: typeof body.driverName === 'string' && body.driverName !== '' ? body.driverName : null,
            contactNumber,
            genderPref,
            notes: typeof body.notes === 'string' && body.notes !== '' ? body.notes : null,
            originLat: body.originLat as number,
            originLng: body.originLng as number,
            destLat: body.destLat as number,
            destLng: body.destLng as number,
        },
    };
}
