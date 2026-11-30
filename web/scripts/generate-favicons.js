const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const source = path.join(__dirname, '../public/assets/logo.svg');
const outputDir = path.join(__dirname, '../public');

const sizes = [512, 256, 128, 64, 32, 16];

async function generate() {
    console.log(`Processing ${source}...`);

    if (!fs.existsSync(source)) {
        console.error('Source file not found!');
        process.exit(1);
    }

    // Generate PNGs
    for (const size of sizes) {
        await sharp(source)
            .resize(size, size)
            .png()
            .toFile(path.join(outputDir, `favicon-${size}.png`));
        console.log(`Generated favicon-${size}.png`);
    }

    // Copy source to favicon.svg
    fs.copyFileSync(source, path.join(outputDir, 'favicon.svg'));
    console.log('Generated favicon.svg');

    // Apple touch icon (180x180)
    await sharp(source)
        .resize(180, 180)
        .png()
        .toFile(path.join(outputDir, 'apple-touch-icon.png'));
    console.log('Generated apple-touch-icon.png');
}

generate().catch(err => {
    console.error(err);
    process.exit(1);
});
