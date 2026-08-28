import Loginpage from '../../../Components/Loginpage/Loginpage'

function AssistantLoginPage({ onLogin, onAdminLogin }) {
  return (
    <Loginpage
      initialRole="assistant"
      onAssistantLogin={onLogin}
      onAdminLogin={onAdminLogin}
    />
  )
}

export default AssistantLoginPage
