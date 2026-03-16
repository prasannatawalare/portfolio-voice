const fs = require('fs');
const pdfParseModule = require('pdf-parse');
const pdfParse = pdfParseModule.default || pdfParseModule;

async function extract() {
  try {
    const dataBuffer = fs.readFileSync('d:/AiVoiceProject/prasanna-resume.pdf');
    const data = await pdfParse(dataBuffer);
    fs.writeFileSync('d:/AiVoiceProject/voice-app/src/app/api/chat/resume.txt', data.text);
    console.log('Successfully extracted resume.txt');
  } catch (err) {
    console.error('Error:', err);
  }
}

extract();
