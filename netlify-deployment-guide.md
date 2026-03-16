# Deployment Guide: Next.js Voice AI App on Netlify

This guide will walk you through deploying your Voice AI Resume platform to Netlify.

## 1. Prerequisites
Before deploying, ensure you have the following:
*   A [GitHub](https://github.com/), [GitLab](https://gitlab.com/), or [Bitbucket](https://bitbucket.org/) account where your project's code is hosted.
*   A [Netlify](https://www.netlify.com/) account.
*   Your API keys ready:
    *   `SARVAM_API_KEY`
    *   `GEMINI_API_KEY`

## 2. Prepare Your Project for Deployment

Netlify inherently supports Next.js (App Router included) out of the box with zero configuration required in most cases.

However, because our app reads a local PDF file natively via the filesystem (`fs.readFileSync`), we need to make sure that PDF file is included in the serverless function bundle when Netlify builds the backend route.

### Update `next.config.ts`
We need to tell Next.js to package the resume PDF into the output directory so the API route can find it in production.

1. Open `d:\AiVoiceProject\voice-app\next.config.ts` (or `.js`).
2. Update it to include the `serverComponentsExternalPackages` and `outputFileTracingIncludes` directives:

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Add this block to ensure the PDF is traced and included in the deployment
  experimental: {
    serverComponentsExternalPackages: ['pdf-parse'], 
    outputFileTracingIncludes: {
      '/api/chat': ['../../../../prasanna-resume.pdf'], // The relative path from the build output to your PDF
    },
  },
};

export default nextConfig;
```

**Important Note on File Paths:**
Currently, your `route.ts` hardcodes an absolute path on your Windows machine:
`const pdfBuffer = fs.readFileSync('d:/AiVoiceProject/prasanna-resume.pdf');`

This **will crash on Netlify** because `D:\` drives don't exist on Linux servers. 

### To fix this before deploying:
1. Move `prasanna-resume.pdf` INTO your `voice-app` folder (e.g., placing it in the root or a `public/` folder).
2. Update `src/app/api/chat/route.ts` to use a relative path based on the working directory:

```typescript
// Replace: fs.readFileSync('d:/AiVoiceProject/prasanna-resume.pdf');
// With:
import path from 'path';
const pdfPath = path.join(process.cwd(), 'prasanna-resume.pdf'); 
const pdfBuffer = fs.readFileSync(pdfPath);
```

### Commit your changes
Run the following commands in your terminal to push the changes to your Git repository:
```bash
git add .
git commit -m "Prepare for Netlify deployment - fixed paths"
git push origin main
```

## 3. Deploy to Netlify

1. Log in to your [Netlify account](https://app.netlify.com/).
2. Click **Add new site** -> **Import from an existing project**.
3. Choose your Git provider (GitHub, GitLab, etc.) and authorize it.
4. Select your repository from the list.

## 4. Configure Build Settings

Netlify should automatically detect that this is a Next.js application. Confirm the settings:

*   **Base directory:** Leave blank (or set to `voice-app` if your repo root is `d:\AiVoiceProject`).
*   **Build command:** `npx run build` or `npm run build`
*   **Publish directory:** `.next`

## 5. Add Environment Variables

This step is critical. Your app will fail to load the AI without these keys.

1. Scroll down to the **Environment variables** section before clicking deploy.
2. Click **Add environment variables** -> **Add a single variable**.
3. Add the following keys exactly as they appear in your local `.env.local` file:
    *   **Key:** `SARVAM_API_KEY` | **Value:** *Your Sarvam Key*
    *   **Key:** `GEMINI_API_KEY` | **Value:** *Your Gemini Key*

## 6. Deploy!

1. Click the **Deploy site** button.
2. Netlify will begin building your Next.js application. You can click on the deployment log to watch the progress.
3. Once finished, Netlify will generate a live URL for your application (e.g., `https://your-app-name.netlify.app`).

## Troubleshooting File Paths on Netlify
If you encounter a `500 Server Error` after deployment, check the Netlify Function logs (Site -> Logs -> Functions). 
If it says `ENOENT: no such file or directory, open '.../prasanna-resume.pdf'`, you may need to adjust the `path.join(process.cwd(), ...)` logic depending on how Netlify packages your specific directory structure. Moving the file into the `public` folder and using the full URL is sometimes an easier alternative for static files.
