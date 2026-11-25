import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, AlertCircle, Loader2, ArrowRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { setupAdmin } from '../lib/api'
import milkeyLogo from '../assets/milkey-logo.png'

export function LoginPage() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [setupMessage, setSetupMessage] = useState('')
    const { login } = useAuth()
    const navigate = useNavigate()

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setIsLoading(true)

        try {
            await login(email, password)
            navigate('/')
        } catch (err: any) {
            setError(err.response?.data?.message || err.message || 'Login failed')
        } finally {
            setIsLoading(false)
        }
    }

    const handleSetup = async () => {
        setIsLoading(true)
        setError('')
        setSetupMessage('')
        try {
            const response = await setupAdmin()
            if (response.success) {
                setSetupMessage(
                    `Default admin created! Email: ${response.response.email}, Password: Admin@123`
                )
            }
        } catch (err: any) {
            if (err.response?.data?.message) {
                setError(err.response.data.message)
            } else {
                setError('Failed to create default admin')
            }
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <div className="admin-ui min-h-screen flex bg-background">
            {/* Admin workspace introduction */}
            <div className="hidden lg:flex lg:w-1/2 xl:w-[52%] flex-col justify-between border-r border-border bg-muted/50 p-12 xl:p-16">
                <div className="flex items-center gap-3">
                    <img src={milkeyLogo} alt="Milkey" className="h-11 w-11 rounded-lg object-cover" />
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight text-foreground">Milkey</h1>
                        <p className="text-sm text-muted-foreground">Dairy management</p>
                    </div>
                </div>
                <div className="max-w-md">
                    <p className="mb-4 text-sm font-medium text-primary">Admin workspace</p>
                    <h2 className="text-4xl font-semibold leading-tight tracking-tight text-foreground xl:text-5xl">Your dairy operations, in one place</h2>
                    <p className="mt-5 text-base leading-relaxed text-muted-foreground">Manage farmers, milk collections, payments and reports from the Milkey admin dashboard.</p>
                    <div className="mt-8 space-y-3 border-t border-border pt-6 text-sm text-muted-foreground">
                        {['Milk collection tracking', 'Farmer and payment management', 'Analytics and reports'].map(feature => (
                            <div key={feature} className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-primary" />{feature}</div>
                        ))}
                    </div>
                </div>
                <div className="text-xs text-muted-foreground">Milkey · Admin panel</div>
            </div>

            {/* Right Side - Login Form */}
            <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
                <div className="w-full max-w-md animate-fade-in">
                    {/* Mobile Logo */}
                    <div className="lg:hidden text-center mb-8">
                        <img src={milkeyLogo} alt="Milkey" className="mx-auto mb-4 h-14 w-14 rounded-xl object-cover" />
                        <h1 className="text-2xl font-semibold text-foreground">Milkey</h1>
                        <p className="text-muted-foreground">Dairy Management System</p>
                    </div>

                    {/* Welcome Text */}
                    <div className="mb-8">
                        <h2 className="text-2xl lg:text-3xl font-semibold tracking-tight text-foreground">Admin sign in</h2>
                        <p className="text-muted-foreground mt-2">Sign in to your admin dashboard</p>
                    </div>

                    {/* Login Form */}
                    <form onSubmit={handleSubmit} className="space-y-5">
                        {/* Error Message */}
                        {error && (
                            <div className="flex items-center gap-3 p-4 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive">
                                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                                <span className="text-sm">{error}</span>
                            </div>
                        )}

                        {/* Setup Message */}
                        {setupMessage && (
                            <div className="p-4 bg-success/10 border border-success/20 rounded-lg text-success text-sm">
                                {setupMessage}
                            </div>
                        )}

                        {/* Email Input */}
                        <div className="space-y-2">
                            <label htmlFor="email" className="text-sm font-medium text-foreground">
                                Email Address
                            </label>
                            <input
                                id="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="admin@milkey.com"
                                className="w-full px-4 py-3.5 bg-muted/50 border border-input rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-colors placeholder:text-muted-foreground/60"
                                required
                            />
                        </div>

                        {/* Password Input */}
                        <div className="space-y-2">
                            <label htmlFor="password" className="text-sm font-medium text-foreground">
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    id="password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter your password"
                                    className="w-full px-4 py-3.5 bg-muted/50 border border-input rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-colors pr-12 placeholder:text-muted-foreground/60"
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    {showPassword ? (
                                        <EyeOff className="w-5 h-5" />
                                    ) : (
                                        <Eye className="w-5 h-5" />
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* Login Button */}
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="w-full py-4 bg-primary text-primary-foreground rounded-lg font-semibold hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background disabled:opacity-50 transition-colors flex items-center justify-center gap-2 text-base"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    Signing in...
                                </>
                            ) : (
                                <>
                                    Sign In
                                    <ArrowRight className="w-5 h-5" />
                                </>
                            )}
                        </button>
                    </form>

                    {/* Setup Section */}
                    <div className="mt-8 pt-8 border-t border-border">
                        <p className="text-sm text-muted-foreground text-center mb-4">
                            First time? Create default admin account
                        </p>
                        <button
                            onClick={handleSetup}
                            disabled={isLoading}
                            className="w-full py-3.5 bg-muted text-foreground rounded-lg font-medium hover:bg-muted/80 disabled:opacity-50 transition-colors border border-border"
                        >
                            Setup Default Admin
                        </button>
                    </div>

                    {/* Help Text */}
                    <p className="text-center text-sm text-muted-foreground mt-6">
                        Need help? Contact{' '}
                        <a href="mailto:support@milkey.com" className="text-primary hover:underline">
                            support@milkey.com
                        </a>
                    </p>
                </div>
            </div>
        </div>
    )
}