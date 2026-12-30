# Vercel par deploy

1. neon.tech par free database banayein aur connection string copy karein.
2. Project ko GitHub par daalein (.env kabhi nahi), phir Vercel me "Add New > Project". Framework: Other. Root Directory: project folder.
3. Environment Variables:
   - DATABASE_URL = Neon wali string
   - DATABASE_SSL = true
   - JWT_SECRET = 64 random characters
   - PUBLIC_SITE_URL = https://aapka-project.vercel.app
4. Deploy. Phir /api/public/health kholein: "database":"pg" dikhna chahiye.
5. Pehla business apne computer ke PowerShell se banayein:

       npm.cmd install
       $env:DATABASE_URL="Neon wali string"
       $env:DATABASE_SSL="true"
       npm.cmd run create-business

6. Website par Sign in me wahi Business code, email aur password likhein.
