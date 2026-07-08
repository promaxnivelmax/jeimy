import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://ytddvxgjqxqniklwrfog.supabase.co";
const supabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl0ZGR2eGdqcXhxbmlrbHdyZm9nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM0ODMyMTksImV4cCI6MjA5OTA1OTIxOX0.clKEmLI1JTHnfhY8LqOHEohZm4-F5aNnTUpx37Qatps";

export const supabase = createClient(supabaseUrl, supabaseKey);
