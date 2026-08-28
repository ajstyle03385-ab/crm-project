import Loginpage from '../../../Components/Loginpage/Loginpage'

function AdminLoginPage({ onLogin, onAssistantLogin }) {
  return (
    <Loginpage
      initialRole="admin"
      onAdminLogin={onLogin}
      onAssistantLogin={onAssistantLogin}
    />
  )
}

export default AdminLoginPage
