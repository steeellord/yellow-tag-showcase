/**
 * Generates a deterministic Multiavatar URL based on a seed.
 * 
 * @param seed - The unique identifier for the user (user.id, registrationNumber, or name)
 * @returns The SVG URL for the avatar
 */
export function getAvatarUrl(seed: string | null | undefined): string {
    const finalSeed = seed || 'guest';
    // Use internal API route to generate avatar server-side
    // This avoids external API blocks (403) and CORS issues
    return `/api/avatar/${encodeURIComponent(finalSeed)}`;
}
