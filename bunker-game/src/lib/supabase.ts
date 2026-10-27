import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
    'https://lufljovyarmzgqkomnnb.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1Zmxqb3Z5YXJtemdxa29tbm5iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU5OTQxNjIsImV4cCI6MjA5MTU3MDE2Mn0.ko7yn7FNbJp6Y0JFtum4mEFpblhOwNG_335jDgEh760'
)

export default supabase
