import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ensure the PDF is packaged with the serverless function when deployed
  experimental: {
    outputFileTracingIncludes: {
      '/api/chat': ['./public/prasanna-resume.pdf'],
    },
  },
};

export default nextConfig;
