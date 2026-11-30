
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('Seeding fake rides...');

    // 1. Create Fake Users (Hosts)
    const hosts = [
        { name: 'Aarav Sharma', email: 'aarav.sharma@example.com', gender: 'MALE', seed: 'Aarav' },
        { name: 'Priya Patel', email: 'priya.patel@example.com', gender: 'FEMALE', seed: 'Priya' },
        { name: 'Rohan Gupta', email: 'rohan.gupta@example.com', gender: 'MALE', seed: 'Rohan' },
        { name: 'Sneha Reddy', email: 'sneha.reddy@example.com', gender: 'FEMALE', seed: 'Sneha' },
        { name: 'Vikram Singh', email: 'vikram.singh@example.com', gender: 'MALE', seed: 'Vikram' },
    ];

    const createdHosts = [];

    for (const host of hosts) {
        const user = await prisma.user.upsert({
            where: { email: host.email },
            update: {},
            create: {
                email: host.email,
                name: host.name,
                gender: host.gender,
                trustScore: Math.floor(Math.random() * (100 - 80 + 1) + 80), // 80-100
            },
        });
        createdHosts.push(user);
        console.log(`Created host: ${user.name}`);
    }

    // 2. Create Fake Rides
    const rides = [
        {
            origin: 'Campus Main Gate',
            destination: 'Chennai Airport (MAA)',
            timeOffset: 2, // hours from now
            price: 350,
            seats: 3,
            hostIndex: 0,
        },
        {
            origin: 'Hostel Block A',
            destination: 'Central Railway Station',
            timeOffset: 5,
            price: 150,
            seats: 2,
            hostIndex: 1,
        },
        {
            origin: 'Library',
            destination: 'Phoenix Marketcity',
            timeOffset: 24, // tomorrow
            price: 100,
            seats: 4,
            hostIndex: 2,
        },
        {
            origin: 'VIT Chennai Main Gate',
            destination: 'Marina Beach',
            timeOffset: 26,
            price: 200,
            seats: 3,
            hostIndex: 3,
        },
        {
            origin: 'Foodys',
            destination: 'Tambaram Station',
            timeOffset: 3,
            price: 50,
            seats: 2,
            hostIndex: 4,
        },
    ];

    for (const ride of rides) {
        const departureTime = new Date();
        departureTime.setHours(departureTime.getHours() + ride.timeOffset);

        await prisma.rideOffer.create({
            data: {
                hostId: createdHosts[ride.hostIndex].id,
                origin: ride.origin,
                destination: ride.destination,
                departureTime: departureTime,
                seats: ride.seats,
                price: ride.price,
                totalTripCost: ride.price * (ride.seats + 1),
                vehicleType: 'CAR',
                vehicleModel: 'Swift Dzire',
                vehicleNumber: 'TN09BQ1234',
                ac: true,
                status: 'OPEN',
                originLat: 12.8406, // Approximate coords
                originLng: 80.1534,
                destLat: 13.0827,
                destLng: 80.2707,
                contactNumber: '+919876543210',
            },
        });
        console.log(`Created ride to ${ride.destination}`);
    }

    console.log('Seeding completed!');
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
